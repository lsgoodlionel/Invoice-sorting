"""展示下一步，并仅对凭证齐全且制度核对无警告的记录快捷打包。"""

from collections import defaultdict
from datetime import datetime
from hashlib import sha256
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from invoice_sorting.batches.items import change_items
from invoice_sorting.batches.service import create_batch
from invoice_sorting.checklist.service import required_missing_count
from invoice_sorting.common.constants import ExpenseStatus, ExportLayout
from invoice_sorting.common.errors import AppError, ok
from invoice_sorting.db.models import Attachment, Batch, Expense, Project
from invoice_sorting.exporter.package import export_batch
from invoice_sorting.policies.review import review_expense
from invoice_sorting.settings.deps import ConfigDep, SessionDep

router = APIRouter(prefix="/api/workflow", tags=["办理导航"])
MAX_BATCH_ITEMS = 1000


class PrepareBatchInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: int | None = None
    duplex: bool = False
    snapshot: str | None = None


def _eligible(
    session: SessionDep, batch: PrepareBatchInput | None = None
) -> tuple[list[Expense], int, int, int, list[dict[str, Any]]]:
    scope = select(Expense)
    if batch is not None:
        scope = scope.where(
            Expense.project_id == batch.project_id, Expense.status == ExpenseStatus.COMPLETE
        )
    rows = session.scalars(
        scope.where(
            Expense.deleted.is_(False),
            Expense.batch_id.is_(None),
            Expense.status.in_(
                (ExpenseStatus.SPENT, ExpenseStatus.INVOICED, ExpenseStatus.COMPLETE)
            ),
        )
        .order_by(Expense.id)
        .options(
            selectinload(Expense.checklist_items),
            selectinload(Expense.project),
            selectinload(Expense.category),
        )
    ).all()
    spent = sum(row.status == ExpenseStatus.SPENT for row in rows)
    incomplete = 0
    policy_attention = 0
    policy_items: list[dict[str, Any]] = []
    eligible = []
    for expense in rows:
        missing = required_missing_count(expense) > 0
        warned = any(item["severity"] == "warning" for item in review_expense(session, expense))
        if missing:
            incomplete += 1
        if warned:
            policy_attention += 1
            if len(policy_items) < 20:
                policy_items.append(
                    {
                        "id": expense.id,
                        "label": expense.item_name
                        or expense.summary
                        or expense.merchant
                        or f"清单 #{expense.id}",
                        "project_name": expense.project.name if expense.project else "未关联项目",
                    }
                )
        if not missing and not warned and expense.status == ExpenseStatus.COMPLETE:
            eligible.append(expense)
    return eligible, spent, incomplete, policy_attention, policy_items


def _snapshot(rows: list[Expense]) -> str:
    # 查询按 ID 排序，同额替换和单条金额变化也需要重新确认。
    return sha256(",".join(f"{row.id}:{row.amount_cents}" for row in rows).encode()).hexdigest()


def _groups(rows: list[Expense]) -> list[dict[str, Any]]:
    grouped: dict[int | None, list[Expense]] = defaultdict(list)
    for expense in rows:
        grouped[expense.project_id].append(expense)
    return [
        {
            "project_id": project_id,
            "project_name": items[0].project.name if items[0].project else "未关联项目",
            "count": len(items),
            "snapshot": _snapshot(items),
            "amount_cents": sum(item.amount_cents for item in items),
        }
        for project_id, items in sorted(
            grouped.items(), key=lambda group: (group[0] is None, group[0] or 0)
        )
    ]


@router.get("/overview")
def overview(session: SessionDep) -> dict[str, Any]:
    eligible, spent, incomplete, policy_attention, policy_items = _eligible(session)
    unassigned = (
        session.scalar(select(func.count(Attachment.id)).where(Attachment.expense_id.is_(None)))
        or 0
    )
    drafts = session.scalar(select(func.count(Batch.id)).where(Batch.status == "draft")) or 0
    return ok(
        {
            "unassigned": unassigned,
            "spent": spent,
            "incomplete": incomplete,
            "policy_attention": policy_attention,
            "policy_items": policy_items,
            "draft_batches": drafts,
            "ready_groups": _groups(eligible),
        }
    )


@router.post("/prepare-batch")
def prepare_batch(
    body: PrepareBatchInput, session: SessionDep, config: ConfigDep
) -> dict[str, Any]:
    selected, *_ = _eligible(session, body)
    if body.snapshot is not None and body.snapshot != _snapshot(selected):
        raise AppError("可打包清单或金额已变化，请重新核对后再生成")
    if not selected:
        raise AppError("当前项目没有可快捷打包的凭证齐全记录")
    if len(selected) > MAX_BATCH_ITEMS:
        raise AppError("记录过多，请在清单中分批处理")
    project = session.get(Project, body.project_id) if body.project_id else None
    name = f"{project.name if project else '未关联项目'}_{datetime.now():%Y%m%d}_待外发"
    batch = create_batch(
        session,
        name=name[:100],
        project_id=body.project_id,
        note="办理导航自动汇集凭证齐全且无制度警示的记录；外发前请复核。",
    )
    change_items(session, config, batch, add=[item.id for item in selected], remove=[])
    export = export_batch(session, config, batch, ExportLayout.BY_EXPENSE, duplex=body.duplex)
    session.commit()
    return ok(
        {
            "batch_id": batch.id,
            "export_id": export.id,
            "count": len(selected),
            "download_url": f"/api/exports/{export.id}/file",
        }
    )

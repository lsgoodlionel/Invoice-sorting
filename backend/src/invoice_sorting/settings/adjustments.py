"""账套内的分类、凭证规则调整申请。审批状态与配置写入在同一事务内。"""

from datetime import datetime
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import JSON, DateTime, String, func, select, update
from sqlalchemy.orm import Mapped, Session, mapped_column

from invoice_sorting.auth.deps import AdminDep, CurrentUserDep
from invoice_sorting.common.errors import AppError, ConflictError, NotFoundError, ok
from invoice_sorting.db.models import Base, Category, ChecklistRule, now
from invoice_sorting.expenses.recompute import refresh_open_expenses
from invoice_sorting.settings.catalog import _ensure_unique_name
from invoice_sorting.settings.deps import ConfigDep, SessionDep
from invoice_sorting.settings.schemas import CategoryCreate, ChecklistRuleCreate
from invoice_sorting.settings.serializers import serialize_category, serialize_rule

router = APIRouter(prefix="/adjustments")


class Adjustment(Base):
    __tablename__ = "config_adjustment"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(20))
    target_id: Mapped[int | None]
    before: Mapped[dict | None] = mapped_column(JSON)
    proposed: Mapped[dict] = mapped_column(JSON)
    reason: Mapped[str]
    applicant_id: Mapped[int | None]
    applicant: Mapped[str]
    reviewer_id: Mapped[int | None]
    reviewer: Mapped[str | None]
    decision_note: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(default="pending")


class Application(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    target_id: int | None = Field(default=None, gt=0)
    reason: str = Field(min_length=1, max_length=500)


class CategoryApplication(Application):
    proposed: CategoryCreate


class RuleApplication(Application):
    proposed: ChecklistRuleCreate


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    decision: Literal["approve", "reject"]
    note: str = Field(default="", max_length=500)


def payload(row):
    return {c.name: getattr(row, c.name) for c in Adjustment.__table__.columns}


def snapshot(session, kind, target_id):
    if target_id is None:
        return None
    row = session.get(Category if kind == "category" else ChecklistRule, target_id)
    if row is None:
        return None
    return serialize_category(row) if kind == "category" else serialize_rule(row)


def validate_target(session: Session, kind: str, data: dict, target: int | None) -> None:
    if kind == "category":
        _ensure_unique_name(session, data["name"], target)
    elif data["category_id"] is not None:
        category = session.get(Category, data["category_id"])
        if not category or category.archived:
            raise ConflictError("适用分类已不存在或已归档")


def submit(session, body, user, kind):
    proposed = body.proposed.model_dump(mode="json")
    if kind == "rule":
        proposed["condition"] = body.proposed.condition.to_json()
    before = snapshot(session, kind, body.target_id)
    if body.target_id is not None and (not before or before.get("archived")):
        raise ConflictError("申请目标已不存在或已归档")
    if before and all(before.get(k) == v for k, v in proposed.items()):
        raise AppError("申请内容与当前配置相同")
    validate_target(session, kind, proposed, body.target_id)
    row = Adjustment(
        kind=kind,
        target_id=body.target_id,
        before=before,
        proposed=proposed,
        reason=body.reason,
        applicant_id=user.id if user else None,
        applicant=user.display_name if user else "本地用户",
    )
    session.add(row)
    session.flush()
    return ok(payload(row))


@router.post("/category")
def submit_category(body: CategoryApplication, session: SessionDep, user: CurrentUserDep):
    return submit(session, body, user, "category")


@router.post("/rule")
def submit_rule(body: RuleApplication, session: SessionDep, user: CurrentUserDep):
    return submit(session, body, user, "rule")


@router.get("")
def history(kind: Literal["category", "rule"], session: SessionDep, user: CurrentUserDep):
    query = select(Adjustment).where(Adjustment.kind == kind)
    if user and user.role != "admin":
        query = query.where(Adjustment.applicant_id == user.id)
    return ok([payload(r) for r in session.scalars(query.order_by(Adjustment.id.desc()))])


@router.post("/{request_id}/decision")
def decide(
    request_id: int, body: Decision, session: SessionDep, config: ConfigDep, admin: AdminDep
):
    if body.decision == "reject" and not body.note:
        raise AppError("请填写驳回原因")
    # 先以单条 SQL 抢占待审记录，同时取得 SQLite 写锁，后续复核、重算失败全部回滚。
    result = session.execute(
        update(Adjustment)
        .where(Adjustment.id == request_id, Adjustment.status == "pending")
        .values(
            status="approved" if body.decision == "approve" else "rejected",
            reviewer_id=admin.id if admin else None,
            reviewer=admin.display_name if admin else "本地管理员",
            decision_note=body.note,
            decided_at=now(),
        )
    )
    row = session.get(Adjustment, request_id)
    if row is None:
        raise NotFoundError("调整申请")
    if not result.rowcount:
        raise ConflictError("申请已处理，请刷新")
    if admin and row.applicant_id == admin.id:
        raise AppError("不能审批自己的申请", status_code=403)
    if body.decision == "approve":
        if snapshot(session, row.kind, row.target_id) != row.before:
            raise ConflictError("原配置已变化，请驳回后重新申请")
        validate_target(session, row.kind, row.proposed, row.target_id)
        model = Category if row.kind == "category" else ChecklistRule
        if row.target_id is None:
            item = model(**row.proposed)
            if row.kind == "category":
                item.sort = (session.scalar(select(func.max(Category.sort))) or 0) + 1
            session.add(item)
        else:
            item = session.get(model, row.target_id)
            for key, value in row.proposed.items():
                setattr(item, key, value)
        session.flush()
        row.target_id = item.id
        refresh_open_expenses(session, config, note=f"调整申请 #{row.id} 已批准")
    session.commit()
    return ok(payload(row))

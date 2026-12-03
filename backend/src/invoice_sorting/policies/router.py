"""管理制度库：查看、预览、下载、上传原文及维护可读规则。"""

import hashlib
import uuid
from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, File, Form, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from sqlalchemy import select

from invoice_sorting.attachments.uploads import save_upload
from invoice_sorting.auth.deps import ADMIN_ONLY
from invoice_sorting.common.errors import AppError, NotFoundError, ok
from invoice_sorting.db.models import Category, ChecklistRule, PolicyDocument, PolicyRule
from invoice_sorting.expenses.recompute import refresh_open_expenses
from invoice_sorting.policies.proposals import identify
from invoice_sorting.policies.seed import policy_root
from invoice_sorting.settings.deps import ConfigDep, SessionDep

router = APIRouter(prefix="/api/policies", tags=["管理制度"])


class RuleInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    article: str = Field(default="", max_length=100)
    title: str = Field(min_length=1, max_length=200)
    explanation: str = Field(default="", max_length=2000)
    check_kind: Literal["reference", "keyword_review", "equipment_review"] = "reference"
    keywords: list[str] = Field(default_factory=list, max_length=20)
    amount_gte: int | None = Field(default=None, ge=0)
    severity: Literal["info", "warning"] = "info"


def _get(session: SessionDep, document_id: int) -> PolicyDocument:
    document = session.get(PolicyDocument, document_id)
    if document is None:
        raise NotFoundError("管理制度")
    return document


def _serialize(document: PolicyDocument) -> dict[str, Any]:
    return {
        "id": document.id,
        "code": document.code,
        "title": document.title,
        "issuer": document.issuer,
        "level": document.level,
        "region": document.region,
        "document_no": document.document_no,
        "published_on": document.published_on.isoformat() if document.published_on else None,
        "effective_on": document.effective_on.isoformat() if document.effective_on else None,
        "expires_on": document.expires_on.isoformat() if document.expires_on else None,
        "source_url": document.source_url,
        "pdf_source_url": document.pdf_source_url,
        "sha256": document.sha256,
        "summary": document.summary,
        "built_in": document.built_in,
        "active": document.active,
        "pdf_url": f"/api/policies/{document.id}/file",
        "rules": [
            {
                "id": rule.id,
                "article": rule.article,
                "title": rule.title,
                "explanation": rule.explanation,
                "check_kind": rule.check_kind,
                "config": rule.config,
                "severity": rule.severity,
                "enabled": rule.enabled,
            }
            for rule in sorted(document.rules, key=lambda item: item.id)
        ],
    }


@router.get("")
def list_policies(session: SessionDep) -> dict[str, Any]:
    rows = session.scalars(select(PolicyDocument).order_by(PolicyDocument.id)).all()
    return ok([_serialize(row) for row in rows])


@router.get("/{document_id}/file")
def policy_file(
    document_id: int, session: SessionDep, config: ConfigDep, download: bool = Query(default=False)
) -> FileResponse:
    document = _get(session, document_id)
    root = policy_root(config).resolve()
    path = (root / document.file_path).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise NotFoundError("制度原文 PDF")
    return FileResponse(
        path,
        media_type="application/pdf",
        filename=f"{document.title}.pdf",
        content_disposition_type="attachment" if download else "inline",
    )


@router.post("", dependencies=ADMIN_ONLY)
def add_policy(
    session: SessionDep,
    config: ConfigDep,
    file: Annotated[UploadFile, File()],
    title: Annotated[str, Form(min_length=1, max_length=300)],
    issuer: Annotated[str, Form(max_length=200)] = "",
    document_no: Annotated[str, Form(max_length=100)] = "",
    level: Annotated[
        Literal["national", "ministerial", "provincial", "municipal", "institution"], Form()
    ] = "institution",
    region: Annotated[str, Form(max_length=30)] = "",
    source_url: Annotated[str, Form(max_length=1000)] = "",
    published_on: Annotated[date | None, Form()] = None,
    effective_on: Annotated[date | None, Form()] = None,
    expires_on: Annotated[date | None, Form()] = None,
) -> dict[str, Any]:
    root = policy_root(config)
    root.mkdir(parents=True, exist_ok=True)
    if source_url and not source_url.startswith("https://"):
        raise AppError("官方来源地址必须使用 HTTPS")
    name = f"{uuid.uuid4().hex}.pdf"
    target = root / name
    try:
        save_upload(file, target)
        with target.open("rb") as handle:
            if handle.read(5) != b"%PDF-":
                raise AppError("管理制度附件必须是 PDF")
        try:
            with target.open("rb") as handle:
                if not PdfReader(handle).pages:
                    raise AppError("管理制度 PDF 没有页面")
        except (PdfReadError, ValueError, OSError) as exc:
            raise AppError("管理制度 PDF 已损坏或无法读取") from exc
        with target.open("rb") as handle:
            digest = hashlib.file_digest(handle, "sha256").hexdigest()
        if effective_on and expires_on and effective_on > expires_on:
            raise AppError("制度生效日期不能晚于失效日期")
        document = PolicyDocument(
            code=f"custom-{uuid.uuid4().hex}",
            title=title.strip(),
            issuer=issuer.strip(),
            document_no=document_no.strip(),
            level=level,
            region=region.strip(),
            source_url=source_url.strip(),
            pdf_source_url="",
            published_on=published_on,
            effective_on=effective_on,
            expires_on=expires_on,
            file_path=name,
            sha256=digest,
            summary="管理员上传，规则需逐条核对并录入。",
            active=True,
        )
        session.add(document)
        session.commit()
        return ok(_serialize(document))
    except Exception:
        target.unlink(missing_ok=True)
        raise


@router.post("/{document_id}/rules", dependencies=ADMIN_ONLY)
def add_rule(document_id: int, body: RuleInput, session: SessionDep) -> dict[str, Any]:
    document = _get(session, document_id)
    if document.built_in:
        raise AppError("内置制度条款不可修改，可另上传本单位补充制度")
    if body.check_kind == "keyword_review" and not body.keywords:
        raise AppError("关键词核对规则至少需要一个关键词")
    if body.check_kind == "equipment_review" and body.amount_gte is None:
        raise AppError("设备金额核对规则需要金额门槛")
    config = (
        {"keywords": body.keywords}
        if body.check_kind == "keyword_review"
        else ({"amount_gte": body.amount_gte} if body.check_kind == "equipment_review" else {})
    )
    session.add(
        PolicyRule(
            document=document,
            article=body.article,
            title=body.title,
            explanation=body.explanation,
            check_kind=body.check_kind,
            config=config,
            severity=body.severity,
        )
    )
    session.commit()
    return ok(_serialize(document))


class Confirmation(BaseModel):
    scope: Literal["project", "ledger"] = "project"
    ids: list[str] = Field(min_length=1, max_length=500)


def _proposals(document_id: int, session: SessionDep, config: ConfigDep) -> dict:
    document = _get(session, document_id)
    if document.built_in or not document.active:
        raise AppError("仅支持已启用的自有制度")
    root = policy_root(config).resolve()
    path = (root / document.file_path).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise NotFoundError("制度原文 PDF")
    with path.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != document.sha256:
            raise AppError("制度文件校验失败，请重新上传")
        handle.seek(0)
        try:
            reader = PdfReader(handle)
            if len(reader.pages) > 100:
                raise AppError("请将制度拆成不超过 100 页的 PDF")
            pages = [page.extract_text() for page in reader.pages]
        except (PdfReadError, ValueError, KeyError, TypeError) as exc:
            raise AppError("无法提取 PDF 文本，请转换后重试") from exc
    categories = list(session.scalars(select(Category).where(Category.archived.is_(False))))
    rows = identify(pages, categories, document.sha256)
    existing = {
        (r.category_id, r.attachment_kind, r.level)
        for r in session.scalars(select(ChecklistRule))
        if not r.condition
    }
    linked = {
        (r.config.get("category"), r.config.get("attachment_kind"), r.config.get("level"))
        for r in document.rules
        if r.enabled and r.check_kind == "material_review"
    }
    for row in rows.values():
        row["exists"] = (row["category"], row["attachment_kind"], row["level"]) in linked
        row["ledger_exists"] = (
            row["category_id"],
            row["attachment_kind"],
            row["level"],
        ) in existing
    return rows


@router.get("/{document_id}/proposals", dependencies=ADMIN_ONLY)
def preview_rules(document_id: int, session: SessionDep, config: ConfigDep) -> dict:
    return ok(list(_proposals(document_id, session, config).values()))


@router.post("/{document_id}/proposals", dependencies=ADMIN_ONLY)
def confirm_rules(
    document_id: int, body: Confirmation, session: SessionDep, config: ConfigDep
) -> dict:
    rows = _proposals(document_id, session, config)
    document = _get(session, document_id)
    if set(body.ids) - rows.keys():
        raise AppError("候选条款或分类已变化，请重新识别")
    count = 0
    for token in dict.fromkeys(body.ids):
        row = rows[token]
        if body.scope == "project":
            if not row["exists"]:
                required = row["level"] == "required"
                session.add(
                    PolicyRule(
                        document=document,
                        article=f"第{row['page']}页",
                        title=f"{row['category']} {'必需' if required else '建议'} {row['label']}",
                        explanation=row["quote"],
                        check_kind="material_review",
                        config={
                            k: row[k] for k in ("category", "attachment_kind", "level", "page")
                        },
                        severity="warning" if required else "info",
                    )
                )
                count += 1
            continue
        if row["ledger_exists"]:
            continue
        session.add(
            ChecklistRule(
                category_id=row["category_id"],
                attachment_kind=row["attachment_kind"],
                level=row["level"],
                condition={},
                hint=f"《{document.title}》制度 #{document.id} 第{row['page']}页 · {row['quote']}",
            )
        )
        count += 1
    if count:
        session.flush()
        if body.scope == "ledger":
            refresh_open_expenses(session, config)
        session.commit()
    return ok(count)


@router.delete("/{document_id}/materials/{rule_id}", dependencies=ADMIN_ONLY)
def remove_material_rule(document_id: int, rule_id: int, session: SessionDep) -> dict:
    document = _get(session, document_id)
    rule = session.get(PolicyRule, rule_id)
    if (
        document.built_in
        or not rule
        or rule.policy_document_id != document_id
        or rule.check_kind != "material_review"
    ):
        raise NotFoundError("分类凭证条款")
    session.delete(rule)
    session.commit()
    return ok(None)

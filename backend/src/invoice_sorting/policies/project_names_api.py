"""查看与维护项目名称、项目别名、地区和制度标题条件。"""

from typing import Annotated

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from invoice_sorting.auth.deps import ADMIN_ONLY
from invoice_sorting.common.errors import ConflictError, NotFoundError, ok
from invoice_sorting.db.models import ProjectNameRule
from invoice_sorting.policies.project_names import NameCategory, infer_category
from invoice_sorting.settings.deps import SessionDep

router = APIRouter(prefix="/api/project-name-rules", tags=["项目名称库"])
Term = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class RuleInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, from_attributes=True)
    name: Term
    category: NameCategory | None = None
    aliases: list[Term] = Field(default_factory=list, max_length=50)
    suggestions: list[Term] = Field(default_factory=list, max_length=50)
    title_terms: list[Term] = Field(min_length=1, max_length=50)
    region: str = Field(default="", max_length=30)
    enabled: bool = True


def serialize(row: ProjectNameRule) -> dict:
    return {"id": row.id, **RuleInput.model_validate(row).model_dump()}


@router.get("")
def list_rules(session: SessionDep) -> dict:
    order = {category: index for index, category in enumerate(NameCategory)}
    rows = session.scalars(select(ProjectNameRule).order_by(ProjectNameRule.id))
    return ok([serialize(row) for row in sorted(rows, key=lambda r: order[r.category])])


def save(row: ProjectNameRule, body: RuleInput, session: SessionDep) -> dict:
    for key, value in body.model_dump(exclude_none=True).items():
        setattr(row, key, value)
    if not row.category:
        row.category = infer_category(row)
    session.add(row)
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ConflictError("项目名称已存在") from exc
    return ok(serialize(row))


@router.post("", dependencies=ADMIN_ONLY)
def create(body: RuleInput, session: SessionDep) -> dict:
    return save(ProjectNameRule(), body, session)


@router.put("/{rule_id}", dependencies=ADMIN_ONLY)
def update(rule_id: int, body: RuleInput, session: SessionDep) -> dict:
    row = session.get(ProjectNameRule, rule_id)
    if row is None:
        raise NotFoundError("项目名称条件")
    return save(row, body, session)

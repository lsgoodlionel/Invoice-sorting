"""分类、经费项目、清单规则的接口形状。"""

from typing import Any

from sqlalchemy.orm import Session

from invoice_sorting.db.models import Category, ChecklistRule, Project
from invoice_sorting.policies.matching import matches


def serialize_category(category: Category) -> dict[str, Any]:
    return {
        "id": category.id,
        "name": category.name,
        "color": category.color,
        "keywords": list(category.keywords or []),
        "route_hint": category.route_hint or "",
        "requires_lab_platform": bool(category.requires_lab_platform),
        "sort": category.sort,
        "archived": bool(category.archived),
    }


def serialize_project(project: Project, session: Session) -> dict[str, Any]:
    return {
        "id": project.id,
        "code": project.code or "",
        "name": project.name,
        "owner": project.owner or "",
        "active": bool(project.active),
        "region": project.region,
        "policy_document_ids": list(project.policy_document_ids or []),
        "policy_matches": matches(session, project),
        "starts_on": project.starts_on.isoformat() if project.starts_on else None,
        "ends_on": project.ends_on.isoformat() if project.ends_on else None,
    }


def serialize_rule(rule: ChecklistRule) -> dict[str, Any]:
    return {
        "id": rule.id,
        "category_id": rule.category_id,
        "attachment_kind": rule.attachment_kind,
        "level": rule.level,
        "condition": dict(rule.condition or {}),
        "hint": rule.hint or "",
    }

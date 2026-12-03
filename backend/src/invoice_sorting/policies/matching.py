"""按明确的国家专项名称或立项地区查找待人工核对的制度。"""

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from invoice_sorting.db.models import PolicyDocument, Project, ProjectNameRule


def region_key(region: str) -> str:
    return re.sub(
        r"(壮族自治区|维吾尔自治区|回族自治区|自治区|特别行政区|省|市)$", "", region.strip()
    )


def normalized(value: str) -> str:
    return "".join(value.casefold().split())


def contains(text: str, words: list[str]) -> bool:
    return any(normalized(word) in text for word in words if normalized(word))


def match_kind(
    project: Project, title: str, level: str, region: str, issuer: str, rules: list[ProjectNameRule]
) -> str | None:
    name = normalized(project.name)
    key = region_key(project.region)
    local = bool(key) and key != "全国" and key == region_key(region)
    named = [r for r in rules if contains(name, [r.name, *r.aliases, *r.suggestions])]
    if named:
        applicable = [r for r in named if not r.region or key == region_key(r.region)]
        if len(applicable) != 1 or not contains(normalized(title), applicable[0].title_terms):
            return None
        if level in ("institution", "enterprise"):
            return (
                "institution"
                if issuer
                and normalized(issuer) in name
                and (not region or region == "全国" or local)
                else None
            )
        return "program" if region == "全国" or local else None
    if level in ("institution", "enterprise") or any(
        word in name for word in ("国家", "中央", "社科", "教育部", "委托")
    ):
        return None
    return "region" if local else None


def matches(session: Session, project: Project) -> dict[int, str]:
    if not project.region:
        return dict.fromkeys(project.policy_document_ids or [], "legacy")
    rules = list(session.scalars(select(ProjectNameRule).where(ProjectNameRule.enabled.is_(True))))
    rows = session.execute(
        select(
            PolicyDocument.id,
            PolicyDocument.title,
            PolicyDocument.level,
            PolicyDocument.region,
            PolicyDocument.issuer,
        )
        .where(PolicyDocument.active.is_(True))
        .order_by(PolicyDocument.id)
    )
    result = {}
    explicit = set(project.policy_document_ids or [])
    for doc_id, *fields in rows:
        kind = "manual" if doc_id in explicit else match_kind(project, *fields, rules)
        if kind:
            result[doc_id] = kind
    return result

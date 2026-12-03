"""按明确的国家专项名称或立项地区查找待人工核对的制度。"""

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from invoice_sorting.db.models import PolicyDocument, Project


def region_key(region: str) -> str:
    return re.sub(
        r"(壮族自治区|维吾尔自治区|回族自治区|自治区|特别行政区|省|市)$", "", region.strip()
    )


PROGRAMS = {
    "nsfc": ("国家自然科学基金", "国自然", "nsfc"),
    "rnd": ("国家重点研发",),
    "social": ("国家社会科学基金", "国家社科"),
    "horizontal": ("横向", "企业委托", "技术合同"),
    "basic": ("中央高校基本科研业务费",),
    "education": ("教育部人文社会科学", "教育部人文社科"),
}


def programs(text: str) -> set[str]:
    text = "".join(text.lower().split())
    return {key for key, words in PROGRAMS.items() if any(word in text for word in words)}


def match_kind(project: Project, title: str, level: str, region: str, issuer: str) -> str | None:
    name = project.name
    types = programs(name)
    if len(types) > 1:
        return None
    key = region_key(project.region)
    local = bool(key) and key != "全国" and key == region_key(region)
    if level == "institution":
        if not issuer or issuer not in name or (region and region != "全国" and not local):
            return None
        same_type = bool(types & programs(title)) or (
            not types and not programs(title) and "纵向" in name and "纵向" in title
        )
        return "institution" if same_type else None
    if types:
        return "program" if types & programs(title) and (region == "全国" or local) else None
    if programs(title) or any(word in name for word in ("国家", "中央", "社科", "教育部", "委托")):
        return None
    if local:
        for program in ("上海市财政科研", "北京市科技计划"):
            if program in title and (program in name or program.replace("市", "") in name):
                return "program"
        return "region"
    return None


def matches(session: Session, project: Project) -> dict[int, str]:
    if not project.region:
        return dict.fromkeys(project.policy_document_ids or [], "legacy")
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
        kind = "manual" if doc_id in explicit else match_kind(project, *fields)
        if kind:
            result[doc_id] = kind
    return result

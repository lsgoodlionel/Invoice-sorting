"""账套独立的项目名称库。只补缺少的初始记录，管理员维护的内容保留。"""

import re
from enum import StrEnum

from sqlalchemy import select
from sqlalchemy.orm import Session

from invoice_sorting.db.models import ProjectNameRule
from invoice_sorting.parsers.regions import PROVINCES


class NameCategory(StrEnum):
    NATIONAL = "national"
    MINISTRY = "ministry"
    PROVINCIAL = "provincial"
    LOCAL = "local"
    ENTERPRISE = "enterprise"
    OTHER_VERTICAL = "other_vertical"
    OTHER_HORIZONTAL = "other_horizontal"


BUILTIN_CATEGORIES = {
    "nsfc": NameCategory.NATIONAL,
    "rnd": NameCategory.NATIONAL,
    "social": NameCategory.NATIONAL,
    "central": NameCategory.NATIONAL,
    "education": NameCategory.MINISTRY,
    "basic": NameCategory.MINISTRY,
    "beijing": NameCategory.PROVINCIAL,
    "shanghai": NameCategory.PROVINCIAL,
    "vertical": NameCategory.OTHER_VERTICAL,
    "horizontal": NameCategory.OTHER_HORIZONTAL,
}


def infer_category(row: ProjectNameRule) -> NameCategory:
    """只用于首次归类，不参与制度匹配。名称优先，地区用作补充线索。"""
    if row.seed_key in BUILTIN_CATEGORIES:
        return BUILTIN_CATEGORIES[row.seed_key]
    name = row.name
    if re.search("企业|公司|厂商|产业委托", name):
        return NameCategory.ENTERPRISE
    if re.search("横向|委托|技术合同|技术服务|技术开发", name):
        return NameCategory.OTHER_HORIZONTAL
    if re.search(
        "部委|教育部|科技部|财政部|工业和信息化部|工信部|卫健委|交通运输部|农业农村部"
        "|自然资源部|水利部|文化和旅游部",
        name,
    ):
        return NameCategory.MINISTRY
    if re.search("国家|中央|国自然|国社科|NSFC", name, re.I):
        return NameCategory.NATIONAL
    if re.search("区级|(?<!自治)区财政|(?<!自治)区科技|县|街道|乡镇|地市|市.+区|省.+市", name):
        return NameCategory.LOCAL
    if re.search("省|自治区|直辖市|^(北京|天津|上海|重庆)市", name):
        return NameCategory.PROVINCIAL
    if re.search("地方|市|开发区", name):
        return NameCategory.LOCAL
    if row.region and row.region != "全国":
        if (
            row.region.endswith(("省", "自治区"))
            or row.region.removesuffix("市") in PROVINCES.values()
        ):
            return NameCategory.PROVINCIAL
        return NameCategory.LOCAL
    return NameCategory.OTHER_VERTICAL


def initial_rules() -> list[ProjectNameRule]:
    def entry(key, name, aliases=(), suggestions=(), region=""):
        return ProjectNameRule(
            seed_key=key,
            category=BUILTIN_CATEGORIES[key],
            name=name,
            aliases=list(aliases),
            suggestions=[name + s for s in suggestions],
            title_terms=[name, *aliases],
            region=region,
            enabled=True,
        )

    return [
        entry(
            "nsfc",
            "国家自然科学基金",
            ("国自然", "NSFC"),
            (
                "面上项目",
                "青年科学基金项目（A类）",
                "青年科学基金项目（B类）",
                "青年科学基金项目（C类）",
                "重点项目",
                "地区科学基金项目",
                "联合基金项目",
                "重大研究计划项目",
            ),
        ),
        entry("rnd", "国家重点研发计划", ("国家重点研发",), ("重点专项",)),
        entry("social", "国家社会科学基金", ("国家社科",), ("重点项目", "一般项目", "青年项目")),
        entry("horizontal", "横向", ("企业委托", "技术合同")),
        entry("basic", "中央高校基本科研业务费"),
        entry("education", "教育部人文社会科学", ("教育部人文社科",)),
        entry("vertical", "纵向"),
        entry("central", "中央财政科研", ("中央财政科研项目",)),
        entry("shanghai", "上海市财政科研", ("上海财政科研",), region="上海市"),
        entry("beijing", "北京市科技计划", ("北京科技计划",), region="北京市"),
    ]


def seed_project_names(session: Session) -> None:
    existing = set(session.scalars(select(ProjectNameRule.seed_key)))
    missing = [rule for rule in initial_rules() if rule.seed_key not in existing]
    uncategorized = list(
        session.scalars(select(ProjectNameRule).where(ProjectNameRule.category == ""))
    )
    for rule in uncategorized:
        rule.category = infer_category(rule)
    if missing or uncategorized:
        session.add_all(missing)
        session.commit()

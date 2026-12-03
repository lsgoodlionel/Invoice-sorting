"""账套独立的项目名称库。只补缺少的初始记录，管理员维护的内容保留。"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from invoice_sorting.db.models import ProjectNameRule


def initial_rules() -> list[ProjectNameRule]:
    def entry(key, name, aliases=(), suggestions=(), region=""):
        return ProjectNameRule(
            seed_key=key,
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
    if missing:
        session.add_all(missing)
        session.commit()

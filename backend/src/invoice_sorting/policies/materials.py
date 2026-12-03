"""只检查已通过项目匹配与有效期审核的分类凭证条款。"""

from sqlalchemy.orm import Session

from invoice_sorting.checklist.service import _attachment_kinds
from invoice_sorting.db.models import Expense, PolicyDocument


def review_materials(session: Session, expense: Expense, document: PolicyDocument) -> list[dict]:
    if not document.active or not expense.category:
        return []
    rules = [
        rule
        for rule in document.rules
        if rule.enabled
        and rule.check_kind == "material_review"
        and rule.config.get("category") == expense.category.name
    ]
    if not rules:
        return []
    kinds = _attachment_kinds(session, expense)
    return [
        {
            "severity": rule.severity,
            "title": rule.title,
            "message": f"未找到相应凭证，请核对《{document.title}》原文：{rule.explanation}",
            "article": rule.article,
            "document_id": document.id,
        }
        for rule in rules
        if rule.config["attachment_kind"] not in kinds
    ]

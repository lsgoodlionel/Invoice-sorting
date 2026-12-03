"""基于项目匹配或历史关联的制度审查；只自动判断可由账本字段客观验证的条件。"""

import unicodedata

from sqlalchemy.orm import Session

from invoice_sorting.db.models import Expense, PolicyDocument
from invoice_sorting.policies.matching import matches
from invoice_sorting.policies.materials import review_materials


def applicable_policies(session: Session, expense: Expense) -> list[dict]:
    project = expense.project
    if project is None:
        return []
    result = []
    for document_id, kind in matches(session, project).items():
        document = session.get(PolicyDocument, document_id)
        if document is None:
            continue
        result.append(
            {
                "id": document.id,
                "match_kind": kind,
                "title": document.title,
                "document_no": document.document_no,
                "effective_on": document.effective_on.isoformat()
                if document.effective_on
                else None,
                "expires_on": document.expires_on.isoformat() if document.expires_on else None,
                "rules": [
                    {"article": rule.article, "title": rule.title, "explanation": rule.explanation}
                    for rule in document.rules
                    if rule.enabled
                ],
            }
        )
    return result


def _normalize(value: str) -> str:
    return "".join(unicodedata.normalize("NFKC", value).casefold().split())


def review_expense(session: Session, expense: Expense) -> list[dict]:
    project = expense.project
    if project is None:
        return []
    findings: list[dict] = []
    if project.starts_on and expense.spent_on < project.starts_on:
        findings.append(
            {
                "severity": "warning",
                "title": "支出早于项目开始日期",
                "message": (
                    "请核对实际业务日期与项目任务书；若清单日期来自晚开的发票，应补充订单或水单。"
                ),
                "article": "项目期限",
                "document_id": None,
            }
        )
    if project.ends_on and expense.spent_on > project.ends_on:
        findings.append(
            {
                "severity": "warning",
                "title": "支出晚于项目结束日期",
                "message": (
                    "请核对实际业务日期、结题及结余资金使用规定；若仅为开票日期，应补充发生日期。"
                ),
                "article": "项目期限",
                "document_id": None,
            }
        )
    texts = (_normalize(expense.item_name or ""), _normalize(expense.summary or ""))
    for document_id, kind in matches(session, project).items():
        if kind == "region":
            continue
        document = session.get(PolicyDocument, document_id)
        if document is None:
            continue
        if document.effective_on and expense.spent_on < document.effective_on:
            continue
        if document.expires_on and expense.spent_on > document.expires_on:
            findings.append(
                {
                    "severity": "warning",
                    "title": "制度已过有效期",
                    "message": f"{document.title}在本笔业务发生时已过标注有效期，请核对后续版本。",
                    "article": "有效期",
                    "document_id": document.id,
                }
            )
            continue
        findings.extend(review_materials(session, expense, document))
        for rule in document.rules:
            if not rule.enabled:
                continue
            if rule.check_kind == "keyword_review":
                hits = [
                    word
                    for word in dict.fromkeys(rule.config.get("keywords", []))
                    if (term := _normalize(word)) and any(term in text for text in texts)
                ]
                if not hits:
                    continue
                message = f"摘要或名称命中“{'、'.join(hits)}”。{rule.explanation}"
            elif rule.check_kind == "equipment_review":
                if not expense.category or expense.category.name != "设备":
                    continue
                unit_price = expense.unit_price_cents
                if unit_price is None or unit_price < rule.config.get("amount_gte", 0):
                    continue
                message = rule.explanation
            else:
                continue
            findings.append(
                {
                    "severity": rule.severity,
                    "title": rule.title,
                    "message": message,
                    "article": rule.article,
                    "document_id": document.id,
                }
            )
    return findings

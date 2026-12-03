"""从 PDF 文本识别可逐项确认的无条件分类凭证要求。"""

import hashlib
import re

from invoice_sorting.common.constants import ATTACHMENT_KIND_LABELS, AttachmentKind
from invoice_sorting.db.models import Category

LABELS = {v: k for k, v in ATTACHMENT_KIND_LABELS.items() if k != AttachmentKind.OTHER}
LABELS.update(
    {
        "付款凭证": AttachmentKind.PAYMENT,
        "支付凭证": AttachmentKind.PAYMENT,
        "采购合同": AttachmentKind.CONTRACT,
        "购销合同": AttachmentKind.CONTRACT,
    }
)
CLAUSE = re.compile(
    r"(?:第[一二三四五六七八九十百零\d]+条|[\d一二三四五六七八九十]+[.、])?"
    r"(?:报销|采购|购买)?(.+?)(?:费|类|费用)?(?:采购|报销|支出)?(?:时)?[：:,，]?"
    r"(必须|应当|需|须|应|需要|建议)(?:同时)?(?:提供|附上|附|提交|上传)[：:]?(.+)"
)


def identify(pages: list[str], categories: list[Category], digest: str) -> dict:
    names = {c.name: c.id for c in categories}
    result = {}
    for page, text in enumerate(pages, 1):
        for raw in re.split(r"[。；;\n]", text):
            if len(raw) > 300:
                continue
            match = CLAUSE.fullmatch(re.sub(r"\s+", "", raw))
            if not match:
                continue
            name, verb, items = match.groups()
            words = re.split(r"[、,，和及与]", items)
            if name not in names or not all(word in LABELS for word in words):
                continue
            level = "suggested" if verb == "建议" else "required"
            for word in words:
                kind = LABELS[word]
                key = (names[name], kind, level)
                token = hashlib.sha256(f"{digest}/{key}/{name}/{page}/{raw}".encode()).hexdigest()
                result.setdefault(
                    key,
                    dict(
                        id=token,
                        category_id=names[name],
                        category=name,
                        attachment_kind=kind,
                        label=ATTACHMENT_KIND_LABELS[kind],
                        level=level,
                        page=page,
                        quote=raw.strip(),
                    ),
                )
    return {row["id"]: row for row in result.values()}

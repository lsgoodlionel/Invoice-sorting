"""仅接受票面字段完整的单张数电普票或专票，复用收集已有 OCR。"""

import re
from dataclasses import replace

from invoice_sorting.parsers.base import ParsedInvoice
from invoice_sorting.parsers.invoice_text import parse_invoice_text
from invoice_sorting.parsers.text_utils import compact, normalize_text, to_cents

IMAGE_PARSER = "digital_image_ocr"
IMAGE_REVIEW = "图片发票请核对票号、日期、购销双方和价税合计后手动确认"
_TITLE = re.compile(r"电子发票\(?(增值税专用发票|普通发票)\)?")
_NUMBER = re.compile(r"发票号码:?([0-9]{20})(?![0-9A-Za-z])")
_TOTAL = re.compile(r"小写\)?¥?(-?(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2})(?![\d.,])")


def parse_image_invoice(raw: str) -> ParsedInvoice | None:
    flat = compact(normalize_text(raw))
    titles = _TITLE.findall(flat)
    if len(titles) != 1 or any(
        flat.count(label) != 1 for label in ("发票号码", "开票日期", "价税合计", "小写")
    ):
        return None
    number = _NUMBER.search(flat)
    total = _TOTAL.search(flat)
    if not number or not total:
        return None
    parsed = parse_invoice_text(raw, IMAGE_PARSER)
    if parsed.invoice_no != number[1] or not parsed.issued_on or parsed.total_cents is None:
        return None
    if parsed.total_cents != to_cents(total[1]):
        return None
    return replace(
        parsed, invoice_type=f"数电发票（{titles[0]}）", warnings=(*parsed.warnings, IMAGE_REVIEW)
    )

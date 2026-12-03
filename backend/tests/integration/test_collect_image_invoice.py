"""税务总局空白票样与基于实测 OCR 的虚构字段回归。"""

import pytest

from invoice_sorting.evidence.base import RecognizedEvidence
from invoice_sorting.evidence.ocr import ocr_available
from invoice_sorting.evidence.text import extract_text
from invoice_sorting.parsers.image_invoice import IMAGE_REVIEW, parse_image_invoice
from tests.conftest import FIXTURES_DIR
from tests.integration.test_import_groups_api import upload

STA = FIXTURES_DIR / "sta"
NUMBER = "24310000000000000001"


def filled(i):
    return (
        (STA / f"{i}.txt")
        .read_text(encoding="utf-8")
        .replace("号码:", "号码:" + NUMBER)
        .replace("日期:", "日期:2024年12月01日")
        .replace("(小写)", "(小写)￥123.45")
    )


@pytest.mark.parametrize("i,kind", [(1, "增值税专用发票"), (2, "普通发票")])
def test_collect_requires_review(client, monkeypatch, i, kind):
    raw = filled(i)
    parsed = parse_image_invoice(raw)
    assert parsed.invoice_type == f"数电发票（{kind}）"
    assert parsed.issued_on.isoformat() == "2024-12-01"
    monkeypatch.setattr(
        "invoice_sorting.importer.service.evidence_records.recognize_file",
        lambda *_: RecognizedEvidence(doc_type="unknown", recognizer="none", raw_text=raw),
    )
    group = upload(client, STA / f"image{i}.jpeg")["groups"][0]
    assert group["summary"]["amount_cents"] == 12345
    assert group["suggested_action"] == "skip"
    assert IMAGE_REVIEW in group["warnings"]


@pytest.mark.parametrize("i", [1, 2])
@pytest.mark.skipif(not ocr_available(), reason="未安装可选 OCR")
def test_official_blank_image(i):
    raw = extract_text(STA / f"image{i}.jpeg").text
    assert "发票" in raw
    assert parse_image_invoice(raw) is None


def test_reject_ambiguous_fields():
    raw = filled(2)
    for invalid in (
        raw + raw,
        raw.replace(NUMBER, NUMBER + "9"),
        raw.replace("12月", "13月"),
        raw.replace("123.45", "123.456"),
        raw.replace("价税合计", "订单实付"),
    ):
        assert parse_image_invoice(invalid) is None


@pytest.mark.skipif(not ocr_available(), reason="未安装可选 OCR")
def test_collect_filled_image(client, tmp_path):
    from PIL import Image, ImageDraw, ImageFont

    path = tmp_path / "sample.png"
    with Image.open(STA / "image2.jpeg") as image:
        draw = ImageDraw.Draw(image)
        for x, y, value in [(1014, 92, NUMBER), (1014, 139, "2024-12-01"), (930, 594, "123.45")]:
            draw.text((x, y), value, fill="black", font=ImageFont.load_default(size=17))
        image.save(path)
    group = upload(client, path)["groups"][0]
    assert IMAGE_REVIEW in group["warnings"]
    assert group["summary"]["amount_cents"] == 12345

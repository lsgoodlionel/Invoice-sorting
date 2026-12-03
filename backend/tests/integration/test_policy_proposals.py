import io

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen.canvas import Canvas

from tests.integration.test_batches_helpers import make_expense


def test_confirm_selected_rules(client):
    pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))
    output = io.BytesIO()
    pdf = Canvas(output)
    pdf.setFont("STSong-Light", 12)
    pdf.drawString(20, 500, "图书报销须附合同、验收单。设备无需提交合同。材料超过五千元须附合同。")
    pdf.save()
    doc = client.post(
        "/api/policies",
        data={"title": "图书制度"},
        files={"file": ("a.pdf", output.getvalue(), "application/pdf")},
    ).json()["data"]
    url = f"/api/policies/{doc['id']}/proposals"
    rows = client.get(url).json()["data"]
    assert len(rows) == 2
    first = rows[0]
    expense = make_expense(client, category_id=first["category_id"])
    assert "图书制度" not in str(expense)
    assert client.post(url, json={"ids": [first["id"], "bad"]}).status_code >= 400
    body = {"ids": [first["id"]]}
    assert client.post(url, json=body).json()["data"] == 1
    assert client.post(url, json=body).json()["data"] == 0
    assert "图书制度" in str(client.get(f"/api/expenses/{expense['id']}").json())

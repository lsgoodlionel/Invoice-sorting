import io

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen.canvas import Canvas

from tests.integration.test_batches_helpers import make_expense, png_bytes, upload


def test_confirm_selected_rules(client):
    pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))
    output = io.BytesIO()
    pdf = Canvas(output)
    pdf.setFont("STSong-Light", 12)
    pdf.drawString(20, 500, "图书报销须附合同、验收单。设备无需提交合同。材料超过五千元须附合同。")
    pdf.save()
    doc = client.post(
        "/api/policies",
        data={"title": "图书制度", "effective_on": "2026-01-01"},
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
    assert "图书制度" not in str(client.get(f"/api/expenses/{expense['id']}").json())
    project = client.post(
        "/api/projects", json={"name": "课题", "policy_document_ids": [doc["id"]]}
    ).json()["data"]
    params = {"category_id": first["category_id"], "project_id": project["id"]}
    assert not make_expense(client, spent_on="2025-12-31", **params)["policy_review"]
    linked = make_expense(client, **params)
    assert linked["policy_review"][0]["severity"] == "warning"
    assert "合同" in linked["policy_review"][0]["title"]
    receipt = upload(client, linked["id"], [("合同.png", png_bytes())], kind="contract")
    assert not receipt["policy_review"]
    body["scope"] = "ledger"
    assert client.post(url, json=body).json()["data"] == 1
    assert client.post(url, json=body).json()["data"] == 0
    assert "图书制度" in str(client.get(f"/api/expenses/{expense['id']}").json())
    saved = next(d for d in client.get("/api/policies").json()["data"] if d["id"] == doc["id"])
    rule_id = saved["rules"][0]["id"]
    assert client.delete(f"/api/policies/{doc['id']}/materials/{rule_id}").status_code == 200
    assert not client.get(url).json()["data"][0]["exists"]

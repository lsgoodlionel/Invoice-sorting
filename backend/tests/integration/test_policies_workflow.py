"""制度原文、项目关联审核和快捷打包的真实 API 路径。"""

from pathlib import Path

from tests.integration.test_batches_helpers import make_expense

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def test_builtin_pdfs_and_project_review(client):
    policies = client.get("/api/policies").json()["data"]
    assert {item["code"] for item in policies} == {
        "national-rnd-2025",
        "nsfc-2021",
        "nsfc-2026",
        "shanghai-2023",
        "beijing-2021",
    }
    shanghai = next(item for item in policies if item["code"] == "shanghai-2023")
    pdf = client.get(shanghai["pdf_url"])
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF-")
    assert pdf.headers["content-disposition"].startswith("inline")
    assert (
        client.get(f"{shanghai['pdf_url']}?download=1")
        .headers["content-disposition"]
        .startswith("attachment")
    )

    project = client.post(
        "/api/projects",
        json={
            "name": "上海课题",
            "policy_document_ids": [shanghai["id"]],
            "starts_on": "2026-01-01",
            "ends_on": "2026-12-31",
        },
    ).json()["data"]
    assert project["policy_document_ids"] == [shanghai["id"]]
    assert (
        client.post(
            "/api/projects",
            json={
                "name": "错误",
                "policy_document_ids": [999999],
            },
        ).status_code
        == 400
    )
    expense = make_expense(
        client,
        project_id=project["id"],
        merchant="商家",
        cents=10000,
        spent_on="2026-06-01",
        summary="罚款",
    )
    assert any(row["article"] == "第三十条" for row in expense["policy_review"])
    assert expense["applicable_policies"][0]["title"] == shanghai["title"]
    assert any(row["article"] == "第九条" for row in expense["applicable_policies"][0]["rules"])
    overview = client.get("/api/workflow/overview").json()["data"]
    assert overview["policy_attention"] == 1
    assert overview["policy_items"][0]["id"] == expense["id"]
    assert overview["ready_groups"] == []


def test_custom_pdf_rule_and_clean_shortcut_batch(client):
    content = (FIXTURES / "invoices" / "not_invoice.pdf").read_bytes()
    uploaded = client.post(
        "/api/policies",
        data={
            "title": "单位补充规定",
            "level": "institution",
            "source_url": "https://example.org/rule",
        },
        files={"file": ("rule.pdf", content, "application/pdf")},
    )
    assert uploaded.status_code == 200, uploaded.text
    policy = uploaded.json()["data"]
    assert client.get(policy["pdf_url"]).content == content
    saved = client.post(
        f"/api/policies/{policy['id']}/rules",
        json={
            "article": "第四条",
            "title": "专项支出复核",
            "explanation": "命中后由财务核对。",
            "check_kind": "keyword_review",
            "keywords": ["礼品"],
            "severity": "warning",
        },
    )
    assert saved.status_code == 200
    project = client.post(
        "/api/projects",
        json={
            "name": "课题A",
            "policy_document_ids": [policy["id"]],
        },
    ).json()["data"]
    clean = make_expense(client, project_id=project["id"], merchant="商家", cents=10000)
    flagged = make_expense(
        client, project_id=project["id"], merchant="商家2", cents=12000, summary="礼品"
    )
    assert clean["status"] == "complete"
    assert flagged["policy_review"]
    overview = client.get("/api/workflow/overview").json()["data"]
    assert overview["ready_groups"][0]["count"] == 1
    prepared = client.post(
        "/api/workflow/prepare-batch",
        json={
            "project_id": project["id"],
            "duplex": True,
        },
    )
    assert prepared.status_code == 200, prepared.text
    result = prepared.json()["data"]
    assert result["count"] == 1
    assert client.get(result["download_url"]).content.startswith(b"PK")
    assert client.get(f"/api/batches/{result['batch_id']}").json()["data"]["item_count"] == 1
    assert (
        client.post(
            "/api/workflow/prepare-batch",
            json={
                "project_id": project["id"],
            },
        ).status_code
        == 400
    )

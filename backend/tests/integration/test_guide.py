from tests.integration.test_batches_helpers import make_expense


def test_prepare_requires_current_selection_when_snapshot_supplied(client):
    make_expense(client, merchant="甲", cents=10000)
    url = "/api/workflow/overview"
    prepare = "/api/workflow/prepare-batch"
    group = client.get(url).json()["data"]["ready_groups"][0]
    make_expense(client, merchant="乙", cents=20000)
    payload = {"project_id": group["project_id"], "snapshot": group["snapshot"]}
    assert client.post(prepare, json=payload).status_code == 400
    current = client.get(url).json()["data"]
    assert current["draft_batches"] == 0
    payload["snapshot"] = current["ready_groups"][0]["snapshot"]
    result = client.post(prepare, json=payload).json()["data"]
    assert result["count"] == 2
    assert client.get(result["download_url"]).content.startswith(b"PK")


def test_missing_voucher_stays_visible(client):
    make_expense(client, with_invoice=False)
    data = client.get("/api/workflow/overview").json()["data"]
    assert data["spent"] == 1
    assert data["ready_groups"] == []

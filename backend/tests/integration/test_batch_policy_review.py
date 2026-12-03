from tests.integration.test_batches_helpers import add_items, make_batch, make_expense


def test_draft_batch_rechecks_project_period_after_edit(client):
    project = client.post("/api/projects", json={"name": "课题", "ends_on": "2026-01-01"}).json()[
        "data"
    ]
    expense = make_expense(client, project_id=project["id"], spent_on="2026-02-01")
    batch = make_batch(client, project_id=project["id"])
    assert add_items(client, batch["id"], [expense["id"]]).is_success
    url = f"/api/batches/{batch['id']}"
    warnings = client.get(url).json()["data"]["policy_warnings"]
    assert warnings[0]["expense_id"] == expense["id"]
    assert client.patch(f"/api/projects/{project['id']}", json={"ends_on": "2026-03-01"}).is_success
    assert not client.get(url).json()["data"]["policy_warnings"]

from tests.integration.test_batches_helpers import make_expense


def test_rule_changes_refresh_existing_expense_without_edit(client):
    expense = make_expense(client)
    url = f"/api/expenses/{expense['id']}"
    assert expense["status"] == "complete"
    response = client.post(
        "/api/checklist-rules",
        json={"attachment_kind": "contract", "level": "required", "condition": {}, "hint": "合同"},
    )
    assert response.is_success, response.text
    assert client.get(url).json()["data"]["status"] != "complete"
    rule = response.json()["data"]["id"]
    assert client.delete(f"/api/checklist-rules/{rule}").is_success
    assert client.get(url).json()["data"]["status"] == "complete"

from fastapi.testclient import TestClient

from invoice_sorting.policies.project_names import seed_project_names
from tests.auth_helpers import MEMBER_PASSWORD, create_user, login
from tests.integration.test_batches_helpers import make_expense

PATH = "/api/project-name-rules"


def test_maintained_conditions_drive_existing_project_and_expense(client):
    project = client.post(
        "/api/projects", json={"name": "海星联合研究", "region": "上海市"}
    ).json()["data"]
    expense = make_expense(client, project_id=project["id"], summary="罚款")
    path = f"/api/expenses/{expense['id']}"
    assert not expense["policy_review"]
    body = {
        "name": "海星计划",
        "aliases": ["海星联合"],
        "suggestions": ["海星青年课题"],
        "region": "上海",
        "title_terms": ["上海市财政科研"],
    }
    rule = client.post(PATH, json=body).json()["data"]
    assert client.post(PATH, json=body).status_code == 409
    assert client.get(path).json()["data"]["policy_review"]
    url = f"{PATH}/{rule['id']}"
    for patch in ({"region": "北京"}, {"title_terms": ["无关制度"]}, {"enabled": False}):
        assert client.put(url, json={**body, **patch}).status_code == 200
        assert not client.get(path).json()["data"]["policy_review"]
    client.put(url, json=body)
    assert client.get(path).json()["data"]["policy_review"]
    assert client.post(PATH, json={**body, "name": "另一个类别"}).status_code == 200
    assert not client.get(path).json()["data"]["policy_review"]


def test_member_reads_but_cannot_change_conditions(auth_app, admin_client):
    create_user(admin_client, "reader")
    client = TestClient(auth_app)
    assert login(client, MEMBER_PASSWORD, "reader").status_code == 200
    rule = client.get(PATH).json()["data"][0]
    body = {k: v for k, v in rule.items() if k != "id"}
    assert client.post(PATH, json=body).status_code == 403
    assert client.put(f"{PATH}/{rule['id']}", json=body).status_code == 403


def test_seed_preserves_edited_and_disabled_entries(client, session):
    rows = client.get(PATH).json()["data"]
    rule = next(r for r in rows if r["name"] == "国家自然科学基金")
    assert "国家自然科学基金面上项目" in rule["suggestions"]
    rid = rule.pop("id")
    assert (
        client.put(
            f"{PATH}/{rid}", json={**rule, "enabled": False, "aliases": ["自定义"]}
        ).status_code
        == 200
    )
    seed_project_names(session)
    after = client.get(PATH).json()["data"]
    assert len(after) == len(rows)
    assert next(r for r in after if r["id"] == rid) == {
        **rule,
        "id": rid,
        "enabled": False,
        "aliases": ["自定义"],
    }

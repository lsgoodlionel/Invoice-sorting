from concurrent.futures import ThreadPoolExecutor

from tests.auth_helpers import create_user, logged_in_client
from tests.integration.test_batches_helpers import make_expense

ROOT = "/api/adjustments"


def test_approval_authority_visibility_and_race(auth_app, admin_client):
    for username in ("applicant", "colleague"):
        create_user(admin_client, username)
    member = logged_in_client(auth_app, "applicant")
    other = logged_in_client(auth_app, "colleague")
    body = {"reason": "课题需要独立归类", "proposed": {"name": "仪器租赁"}}
    request = member.post(f"{ROOT}/category", json=body).json()["data"]
    decision = f"{ROOT}/{request['id']}/decision"
    approve = {"decision": "approve"}
    assert request["status"] == "pending"
    assert other.get(f"{ROOT}?kind=category").json()["data"] == []
    assert len(member.get(f"{ROOT}?kind=category").json()["data"]) == 1
    assert member.post(decision, json=approve).status_code == 403
    assert not any(x["name"] == "仪器租赁" for x in member.get("/api/categories").json()["data"])
    create_user(admin_client, "approver2", role="admin")
    second_admin = logged_in_client(auth_app, "approver2")
    with ThreadPoolExecutor(2) as pool:
        results = list(
            pool.map(lambda http: http.post(decision, json=approve), (admin_client, second_admin))
        )
    assert sorted(x.status_code for x in results) == [200, 409]
    assert sum(x["name"] == "仪器租赁" for x in member.get("/api/categories").json()["data"]) == 1
    body["proposed"]["name"] = "自行审批"
    own = admin_client.post(f"{ROOT}/category", json=body).json()["data"]
    assert admin_client.post(f"{ROOT}/{own['id']}/decision", json=approve).status_code == 403


def test_stale_changes_can_be_rejected(client):
    cat = client.post("/api/categories", json={"name": "仪器租赁"}).json()["data"]
    body = {"target_id": cat["id"], "reason": "规范命名", "proposed": {"name": "仪器服务"}}
    row = client.post(f"{ROOT}/category", json=body).json()["data"]
    client.patch(f"/api/categories/{cat['id']}", json={"route_hint": "新要求"})
    path = f"{ROOT}/{row['id']}/decision"
    assert client.post(path, json={"decision": "approve"}).status_code == 409
    assert client.get(f"{ROOT}?kind=category").json()["data"][0]["status"] == "pending"
    assert client.post(path, json={"decision": "reject"}).status_code == 400
    rejected = client.post(path, json={"decision": "reject", "note": "请按新要求修订"}).json()[
        "data"
    ]
    assert rejected["status"] == "rejected"
    assert rejected["decision_note"] == "请按新要求修订"


def test_rule_applies_to_existing_open_expense(client):
    expense = make_expense(client)
    values = {"attachment_kind": "contract", "hint": "审批后补合同", "level": "required"}
    body = {"proposed": values, "reason": "新合同要求"}
    row = client.post(f"{ROOT}/rule", json=body).json()["data"]
    url = f"/api/expenses/{expense['id']}"
    assert "审批后补合同" not in str(client.get(url).json())
    approved = client.post(f"{ROOT}/{row['id']}/decision", json={"decision": "approve"}).json()[
        "data"
    ]
    assert "审批后补合同" in str(client.get(url).json())
    values["hint"] = "修订合同要求"
    row = client.post(f"{ROOT}/rule", json={**body, "target_id": approved["target_id"]}).json()[
        "data"
    ]
    assert (
        client.post(f"{ROOT}/{row['id']}/decision", json={"decision": "approve"}).status_code == 200
    )
    assert "修订合同要求" in str(client.get(url).json())


def test_enterprise_application_is_tenant_local(tmp_path):
    from fastapi.testclient import TestClient

    from tests.platform_helpers import platform_app
    from tests.tenancy_helpers import add_member, host_headers, login_at

    app = platform_app(tmp_path)
    add_member(app, "alpha", "researcher")
    with TestClient(app) as member, TestClient(app) as admin, TestClient(app) as other:
        for http, slug, username in (
            (member, "alpha", "researcher"),
            (admin, "alpha", "alpha-admin"),
            (other, "beta", "beta-admin"),
        ):
            http.headers.update(host_headers(slug))
            assert login_at(http, username, slug=slug).is_success
        expense = make_expense(member)
        condition = {"enterprise_names": ["第一企业有限公司"]}
        body = {
            "reason": "企业材料",
            "proposed": {
                "attachment_kind": "contract",
                "condition": condition,
                "hint": "企业专用合同",
            },
        }
        row = member.post(f"{ROOT}/rule", json=body).json()["data"]
        path = f"{ROOT}/{row['id']}/decision"
        assert not other.get(f"{ROOT}?kind=rule").json()["data"]
        assert other.post(path, json={"decision": "approve"}).status_code == 404
        approved = admin.post(path, json={"decision": "approve"}).json()["data"]
        assert approved["proposed"]["condition"] == condition
        url = f"/api/expenses/{expense['id']}"
        assert "企业专用合同" not in str(member.get(url).json())
        assert admin.put("/api/settings", json={"buyer_name": "第一企业有限公司"}).is_success
        assert "企业专用合同" in str(member.get(url).json())

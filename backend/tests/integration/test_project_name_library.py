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


def test_upgrade_pre_category_database_twice(tmp_path):
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    from invoice_sorting.db.models import ProjectNameRule
    from invoice_sorting.db.session import create_db_engine, init_db

    engine = create_db_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with engine.begin() as conn:
        conn.exec_driver_sql("""CREATE TABLE project_name_rule (
            id INTEGER PRIMARY KEY, seed_key VARCHAR(50) UNIQUE, name VARCHAR(100) UNIQUE NOT NULL,
            aliases JSON NOT NULL, suggestions JSON NOT NULL, title_terms JSON NOT NULL,
            region VARCHAR(30) NOT NULL, enabled BOOLEAN NOT NULL)""")
        conn.exec_driver_sql("""INSERT INTO project_name_rule VALUES
            (1,'nsfc','已自定义的基金','["别名"]','[]','["保留"]','',0),
            (2,NULL,'企业委托研究','[]','[]','["技术"]','江苏省',1),
            (3,NULL,'市科技计划','[]','[]','["科研"]','苏州市',1),
            (4,NULL,'合作横向','[]','[]','["合作"]','',1),
            (5,NULL,'自主课题','[]','[]','["项目"]','江苏',1),
            (6,NULL,'上海市浦东新区专项','[]','[]','["项目"]','上海市',1),
            (7,NULL,'浙江省杭州市项目','[]','[]','["项目"]','浙江省',1)""")
    init_db(engine)
    with Session(engine) as db:
        seed_project_names(db)
        assert [db.get(ProjectNameRule, i).category for i in range(1, 8)] == [
            "national",
            "enterprise",
            "local",
            "other_horizontal",
            "provincial",
            "local",
            "local",
        ]
        db.get(ProjectNameRule, 1).category = "other_vertical"
        db.commit()
    init_db(engine)
    with Session(engine) as db:
        seed_project_names(db)
        rule = db.scalars(select(ProjectNameRule).where(ProjectNameRule.seed_key == "nsfc")).one()
        assert (rule.category, rule.name, rule.aliases, rule.title_terms, rule.enabled) == (
            "other_vertical",
            "已自定义的基金",
            ["别名"],
            ["保留"],
            False,
        )
    engine.dispose()


def test_category_order_and_updates_have_no_matching_effect(client):
    body = {"name": "合作课题", "title_terms": ["上海市财政科研"], "category": "enterprise"}
    assert client.post(PATH, json={**body, "category": "invalid"}).status_code == 422
    rule = client.post(PATH, json=body).json()["data"]
    path = f"{PATH}/{rule['id']}"
    project = client.post("/api/projects", json={"name": "合作课题", "region": "上海"}).json()[
        "data"
    ]
    assert "program" in project["policy_matches"].values()
    assert (
        client.put(path, json={**body, "category": "local"}).json()["data"]["category"] == "local"
    )
    del body["category"]
    assert client.put(path, json=body).json()["data"]["category"] == "local"
    assert (
        client.get("/api/projects").json()["data"][0]["policy_matches"] == project["policy_matches"]
    )
    client.post(PATH, json={**body, "name": "企业专项"})
    categories = [r["category"] for r in client.get(PATH).json()["data"]]
    assert list(dict.fromkeys(categories)) == [
        "national",
        "ministry",
        "provincial",
        "local",
        "enterprise",
        "other_vertical",
        "other_horizontal",
    ]

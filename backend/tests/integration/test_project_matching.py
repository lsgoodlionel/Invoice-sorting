from sqlalchemy.orm import Session

from invoice_sorting.db.models import Project
from invoice_sorting.db.session import create_db_engine, init_db
from invoice_sorting.migration.merge_apply import apply_catalog
from invoice_sorting.migration.merge_index import load_local_index
from invoice_sorting.migration.merge_plan_catalog import plan_catalog
from invoice_sorting.policies.matching import match_kind, matches
from invoice_sorting.policies.project_names import initial_rules
from tests.integration.test_batches_helpers import make_expense


def test_upgrade_and_merge_old_ledger(tmp_path):
    old = create_db_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with old.begin() as conn:
        conn.exec_driver_sql(
            "CREATE TABLE project (id INTEGER PRIMARY KEY, code TEXT, name TEXT, owner TEXT, "
            "active BOOLEAN, policy_document_ids JSON, starts_on DATE, ends_on DATE)"
        )
        conn.exec_driver_sql(
            "INSERT INTO project VALUES (1,'A','课题','张',1,'[7]','2026-01-01',NULL)"
        )
    init_db(old)
    init_db(old)
    target = create_db_engine(f"sqlite:///{tmp_path / 'local.db'}")
    init_db(target)
    with Session(old) as pkg, Session(target) as db:
        source = pkg.get(Project, 1)
        assert (source.region, source.code, source.owner, str(source.starts_on)) == (
            "",
            "A",
            "张",
            "2026-01-01",
        )
        assert matches(pkg, source) == {7: "legacy"}
        local = Project(name="课题", region="北京", policy_document_ids=[7])
        db.add(local)
        db.flush()
        plan, _ = plan_catalog(pkg, load_local_index(db))
        _, ids = apply_catalog(db, pkg, plan)
        assert ids[1] != local.id
        assert db.get(Project, ids[1]).policy_document_ids == []
        assert local.policy_document_ids == [7]
    old.dispose()
    target.dispose()


def test_programs_and_region_suggestion(client):
    def create(name):
        return client.post("/api/projects", json={"name": name, "region": "上海市"}).json()["data"]

    project = create("材料研究")
    expense = make_expense(client, project_id=project["id"], summary="罚款")
    assert expense["applicable_policies"][0]["match_kind"] == "region"
    assert not expense["policy_review"]
    assert not create("横向项目")["policy_matches"]
    policies = client.get("/api/policies").json()["data"]
    assert create("国家社科项目")["policy_matches"] == {
        str(p["id"]): "program" for p in policies if p["code"] == "nssf-2021"
    }
    doc_id = expense["applicable_policies"][0]["id"]
    assert create("上海市财政科研项目")["policy_matches"][str(doc_id)] == "program"
    updated = client.patch(
        f"/api/projects/{project['id']}", json={"policy_document_ids": [doc_id]}
    ).json()["data"]
    assert updated["policy_matches"][str(doc_id)] == "manual"
    assert client.get(f"/api/expenses/{expense['id']}").json()["data"]["policy_review"]


def test_institution_requires_both_issuer_and_type():
    def match(name):
        return match_kind(
            Project(name=name, region="上海"),
            "横向科研管理办法",
            "institution",
            "上海市",
            "示例大学",
            initial_rules(),
        )

    assert match("示例大学横向课题") == "institution"
    assert match("示例大学纵向课题") is None
    assert match("其他大学横向课题") is None

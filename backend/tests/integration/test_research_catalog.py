"""默认分类、真实上传与旧账套增量升级。"""

import pytest
from sqlalchemy import delete, select

from invoice_sorting.db.models import AppSetting, Category, ChecklistRule
from invoice_sorting.db.research_categories import RESEARCH_CATEGORIES
from invoice_sorting.db.seed import sync_default_keywords, sync_default_rules
from invoice_sorting.importer.classify import suggest_category
from tests.evidence_factory import png
from tests.integration.test_import_groups_api import checklist, confirm, detail, payload, upload


def cat(session, name):
    return session.scalar(select(Category).where(Category.name == name))


def rules(session, category):
    return session.scalars(
        select(ChecklistRule).where(ChecklistRule.category_id == category.id)
    ).all()


def test_every_category_has_specific_rules(session):
    for category in session.scalars(select(Category)):
        assert rules(session, category), category.name


@pytest.mark.parametrize("name,spec", RESEARCH_CATEGORIES.items())
def test_research_category_suggestion(session, name, spec):
    assert suggest_category(session, "", spec[2][-1], "") == cat(session, name).id


@pytest.mark.parametrize(
    "name,kind",
    [
        ("测试化验加工-项目样品-检测报告.png", "acceptance"),
        ("培训进修-进修项目-培训通知.png", "meeting"),
        ("出版与知识产权-成果登记-缴费回执.png", "payment"),
        ("劳务与专家咨询-评审-用途说明.png", "statement"),
    ],
)
def test_upload_named_evidence(client, session, tmp_path, name, kind):
    group = upload(client, png(tmp_path, name))["groups"][0]
    assert group["attachments"][0]["kind"] == kind
    assert group["summary"]["category_id"] == cat(session, name.split("-")[0]).id


def test_upgrade_preserves_prior_choices(session):
    custom = cat(session, "测试化验加工")
    custom.archived, custom.route_hint, custom.keywords = True, "自定义流程", ["保留"]
    office = cat(session, "办公用品")
    office.keywords = ["仅自定义"]
    for row in rules(session, custom):
        session.delete(row)
    missing = cat(session, "培训进修")
    for row in rules(session, missing):
        session.delete(row)
    session.flush()
    session.delete(missing)
    session.execute(delete(ChecklistRule).where(ChecklistRule.category_id == office.id))
    session.get(AppSetting, "keywords_version").value = "4"
    session.get(AppSetting, "rules_version").value = "6"
    session.commit()
    for _ in range(2):
        sync_default_keywords(session)
        sync_default_rules(session)
    assert custom.archived and (custom.route_hint, custom.keywords) == ("自定义流程", ["保留"])
    assert office.keywords == ["仅自定义"]
    assert rules(session, custom) == rules(session, office) == []
    assert len(rules(session, cat(session, "培训进修"))) == 2


def test_ocr_gaps_stay_within_field(session):
    assert suggest_category(session, "", "样 品 检 测", "") == cat(session, "测试化验加工").id
    assert suggest_category(session, "", "样 品\n检 测", "") == cat(session, "其他").id
    assert suggest_category(session, "", "Ａ４纸", "") == cat(session, "办公用品").id


def test_jump_from_v3_keeps_deleted_v2_keyword(session):
    office = cat(session, "办公用品")
    office.keywords = ["我的用品"]
    session.get(AppSetting, "keywords_version").value = "3"
    session.commit()
    sync_default_keywords(session)
    assert "收纳" not in office.keywords
    assert {"我的用品", "无线装订本"} <= set(office.keywords)


def test_detection_report_satisfies_suggested_checklist(client, tmp_path):
    data = upload(client, png(tmp_path, "测试化验加工-样品检测-检测报告.png"))
    group = data["groups"][0]
    result = confirm(
        client,
        data,
        payload(group, merchant="样品检测中心", amount_cents=5000, spent_on="2026-12-03"),
    )
    items = checklist(detail(client, result["created"][0]))
    assert items["acceptance"] == ("suggested", "present")
    assert items["order"] == ("suggested", "missing")

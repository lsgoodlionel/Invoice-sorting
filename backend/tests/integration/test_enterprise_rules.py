import pytest
from fastapi.testclient import TestClient

from invoice_sorting.checklist.service import condition_matches
from invoice_sorting.db.models import Attachment, Expense, InvoiceData
from tests.integration.test_batches_helpers import make_expense
from tests.platform_helpers import login_platform, platform_app
from tests.tenancy_helpers import add_member, host_headers, login_at

RULES = "/api/checklist-rules"
CONDITION = {"enterprise_names": ["alpha 账套", "第一企业有限公司"]}
RULE = {"attachment_kind": "contract", "condition": CONDITION, "hint": "企业合同"}


def test_invoice_buyer_is_exact_and_independent_of_seller():
    invoice = InvoiceData(buyer_name=" 第一企业有限公司 ", seller_name="其他商家")
    expense = Expense(
        merchant="第一企业有限公司", attachments=[Attachment(kind="invoice", invoice_data=invoice)]
    )
    assert condition_matches(CONDITION, expense)
    invoice.buyer_name = "第一企业有限公司分公司"
    invoice.seller_name = "第一企业有限公司"
    assert not condition_matches(CONDITION, expense)


def test_tenant_isolation_permissions_and_refresh(tmp_path):
    app = platform_app(tmp_path)
    add_member(app, "beta", "beta-member")
    with TestClient(app) as member, TestClient(app) as alpha, TestClient(app) as beta:
        for client, slug, username in (
            (member, "beta", "beta-member"),
            (alpha, "alpha", "alpha-admin"),
            (beta, "beta", "beta-admin"),
        ):
            client.headers.update(host_headers(slug))
            assert login_at(client, username, slug=slug).is_success
        assert member.post(RULES, json=RULE).status_code == 403
        for client in (alpha, beta):
            response = client.post(RULES, json=RULE)
            assert response.is_success, response.text
        assert any(r["condition"] == CONDITION for r in member.get(RULES).json()["data"])
        a = make_expense(alpha)
        b = make_expense(beta)
        assert a["status"] == "invoiced"
        assert b["status"] == "complete"
        assert beta.put("/api/settings", json={"buyer_name": "第一企业有限公司"}).is_success
        assert beta.get(f"/api/expenses/{b['id']}").json()["data"]["status"] == "invoiced"
        ops = login_platform(app)
        assert ops.patch("/api/platform/tenants/alpha", json={"name": "更名后"}).is_success
        assert alpha.get(f"/api/expenses/{a['id']}").json()["data"]["status"] == "complete"


@pytest.mark.parametrize("names", [[], [" "], ["甲" * 201], ["甲"] * 21])
def test_rejects_invalid_enterprise_condition(client, names):
    result = client.post(RULES, json={**RULE, "condition": {"enterprise_names": names}})
    assert result.status_code == 422

"""凭证规则读取当前业务库所属账套的名称。"""

from sqlalchemy.orm import Session, sessionmaker

from invoice_sorting.control.repository import find_tenant
from invoice_sorting.tenancy.runtime import TenantContext


def bind_tenant_name(control_factory: sessionmaker[Session], context: TenantContext) -> None:
    """按业务库绑定账套名称的查询来源，后台和请求内重算使用相同的归属。"""

    def tenant_name() -> str:
        with control_factory() as control:
            tenant = find_tenant(control, context.slug)
            return tenant.name if tenant else ""

    context.session_factory.configure(info={"resolve_tenant_name": tenant_name})

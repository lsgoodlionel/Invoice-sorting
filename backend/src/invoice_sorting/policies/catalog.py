"""经人工核对的公开制度目录。原文 PDF 随安装包分发并复制到各账套。"""

from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True)
class BuiltinPolicy:
    code: str
    filename: str
    title: str
    issuer: str
    level: str
    region: str
    document_no: str
    published_on: date
    effective_on: date
    expires_on: date | None
    source_url: str
    pdf_source_url: str
    summary: str
    rules: tuple[dict, ...]


PROHIBITED = ["罚款", "捐款", "赞助", "偿还债务"]

BUILTIN_POLICIES = (
    BuiltinPolicy(
        code="nsfc-2021",
        filename="nsfc-2021.pdf",
        title="国家自然科学基金资助项目资金管理办法",
        issuer="财政部、国家自然科学基金委员会",
        level="ministerial",
        region="全国",
        document_no="财教〔2021〕177号",
        published_on=date(2021, 9, 28),
        effective_on=date(2021, 9, 28),
        expires_on=None,
        source_url="https://www.nsfc.gov.cn/p1/3281/3286/3296/3323/70483.html",
        pdf_source_url=(
            "https://ias.caas.cn/publish/bjxmsyyjs2024/docs/2022-09/"
            "9aa799e1c305496e981a444154f12de1.pdf"
        ),
        summary=(
            "适用于国家自然科学基金资助项目，区分包干制与预算制。"
            "PDF 由中国农业科学院公开保存；2026 年依托单位管理补充意见可一并关联。"
        ),
        rules=(
            {
                "article": "第九条",
                "title": "直接费用范围",
                "explanation": "设备费、业务费和劳务费须与项目研究直接相关。",
                "check_kind": "reference",
                "severity": "info",
            },
            {
                "article": "第二十七条",
                "title": "禁止列支无关费用",
                "explanation": (
                    "不得列支与项目任务无关的支出、个人负担费用及罚款、捐款、"
                    "赞助、投资、偿还债务等。关键词命中仅供人工核对。"
                ),
                "check_kind": "keyword_review",
                "config": {"keywords": PROHIBITED},
                "severity": "warning",
            },
        ),
    ),
    BuiltinPolicy(
        code="nsfc-2026",
        filename="nsfc-2026.pdf",
        title="关于进一步加强依托单位国家自然科学基金项目资金管理工作的若干意见",
        issuer="国家自然科学基金委员会",
        level="ministerial",
        region="全国",
        document_no="国科金发财〔2026〕3号",
        published_on=date(2026, 1, 14),
        effective_on=date(2026, 1, 14),
        expires_on=None,
        source_url="https://www.nsfc.gov.cn/p1/3381/2822/99724.html",
        pdf_source_url=(
            "https://jcc.neu.edu.cn/_upload/article/files/6f/bb/"
            "6c6950aa42de918e84414bfc61a5/"
            "641c9482-8842-4cab-94ed-28bee81835bc.pdf"
        ),
        summary=(
            "2026 年对依托单位的过程管理提出补充要求，建议与财教〔2021〕177号同时关联。"
            "PDF 由东北大学公开保存。"
        ),
        rules=(
            {
                "article": "一（一）5",
                "title": "日常办公条件由单位保障",
                "explanation": (
                    "依托单位应提供实验场所、通用办公设备和日常办公用品等基本科研条件。"
                    "命中办公用途词时提示核对项目专用性及单位内部制度。"
                ),
                "check_kind": "keyword_review",
                "config": {"keywords": ["办公电脑", "打印机", "日常办公用品"]},
                "severity": "warning",
            },
            {
                "article": "一（二）8",
                "title": "支出及凭证审核",
                "explanation": (
                    "依托单位对原始凭证、必要性、真实性和经济性进行审查，项目资金单独核算。"
                ),
                "check_kind": "reference",
                "severity": "info",
            },
        ),
    ),
    BuiltinPolicy(
        code="national-rnd-2025",
        filename="national-rnd-2025-extract.pdf",
        title="国家重点研发计划资金管理办法",
        issuer="财政部、科技部",
        level="national",
        region="全国",
        document_no="财教〔2025〕2号",
        published_on=date(2025, 1, 27),
        effective_on=date(2025, 1, 27),
        expires_on=None,
        source_url="https://www.most.gov.cn/tztg/202501/t20250127_193021.html",
        pdf_source_url="https://www.mof.gov.cn/gkml/caizhengwengao/wg2025/wg202501/202504/P020250402353559554203.pdf",
        summary=(
            "适用于中央财政前补助支持的国家重点研发计划；"
            "内置 PDF 从财政部文告原件第 6—13 页截取，保留通知及办法全文。"
            "后补助与其他来源资金另按相应规定管理。"
        ),
        rules=(
            {
                "article": "第三条",
                "title": "适用范围",
                "explanation": (
                    "本办法主要规范中央财政安排的前补助项目资金；后补助和其他来源资金适用不同制度。"
                ),
                "check_kind": "reference",
                "severity": "info",
            },
            {
                "article": "第二十条",
                "title": "直接费用范围",
                "explanation": (
                    "直接费用为与项目实施直接相关的设备费、业务费和劳务费；"
                    "差旅、会议、材料等属于业务费范围。"
                ),
                "check_kind": "reference",
                "severity": "info",
            },
            {
                "article": "第三十九条",
                "title": "禁止列支个人费用等",
                "explanation": (
                    "不得列支与项目任务无关的费用、个人负担费用及罚款、捐款、赞助、"
                    "投资、偿还债务等；关键词命中仅提示人工核对，不直接判定违规。"
                ),
                "check_kind": "keyword_review",
                "config": {"keywords": PROHIBITED},
                "severity": "warning",
            },
        ),
    ),
    BuiltinPolicy(
        code="shanghai-2023",
        filename="shanghai-2023.pdf",
        title="上海市财政科研项目专项经费管理办法",
        issuer="上海市财政局、上海市科学技术委员会",
        level="municipal",
        region="上海市",
        document_no="沪财发〔2023〕4号",
        published_on=date(2023, 4, 3),
        effective_on=date(2023, 4, 1),
        expires_on=date(2028, 3, 31),
        source_url="https://www.shanghai.gov.cn/gwk/search/content/xxfbdf0000020739",
        pdf_source_url="https://www.shanghai.gov.cn/cmsres/dd/dd696117090d476b9d0ae80382dfd1eb/2749070b01ff46d4cfad903babc8cd61.pdf",
        summary="适用于上海市级财政科研项目专项经费；市级另有规定的从其规定。",
        rules=(
            {
                "article": "第九条",
                "title": "直接费用范围",
                "explanation": (
                    "直接费用包括设备费、业务费和劳务费；业务费覆盖材料、测试化验加工、差旅会议等。"
                ),
                "check_kind": "reference",
                "severity": "info",
            },
            {
                "article": "第九条（一）",
                "title": "大型仪器联合评议",
                "explanation": (
                    "使用专项经费购置单台、套、件价格在 50 万元以上的设备，"
                    "应按上海市大型科学仪器设施联合评议规定执行；仅作提醒，不能据此代替审批。"
                ),
                "check_kind": "equipment_review",
                "config": {"amount_gte": 50000000},
                "severity": "warning",
            },
            {
                "article": "第三十条",
                "title": "不得列支无关及个人费用",
                "explanation": (
                    "不得列支与项目任务无关、个人负担及罚款、捐款、赞助、"
                    "投资、偿还债务等费用；关键词命中仅提示人工核对。"
                ),
                "check_kind": "keyword_review",
                "config": {"keywords": PROHIBITED},
                "severity": "warning",
            },
        ),
    ),
    BuiltinPolicy(
        code="beijing-2021",
        filename="beijing-2021.pdf",
        title="北京市科技计划项目（课题）经费管理办法",
        issuer="北京市财政局、北京市科学技术委员会、中关村科技园区管理委员会",
        level="municipal",
        region="北京市",
        document_no="京财科文〔2021〕1822号",
        published_on=date(2021, 9, 23),
        effective_on=date(2021, 10, 1),
        expires_on=None,
        source_url="https://www.beijing.gov.cn/zhengce/gfxwj/202109/t20210924_2500788.html",
        pdf_source_url="https://ivf.caas.cn/docs/2024-09/daed31fdd4b74b7e8be8d79fb65ad216.pdf",
        summary=(
            "适用于北京市市级财政资金支持的科技计划项目（课题），且以事前直接补助为主；"
            "包干制试点另按相应规定。PDF 由中国农业科学院公开保存，政策状态以北京市官网为准。"
        ),
        rules=(
            {
                "article": "第八条",
                "title": "适用支持方式",
                "explanation": (
                    "办法主要适用于事前直接补助项目；包干制项目依据相应经费管理制度执行。"
                ),
                "check_kind": "reference",
                "severity": "info",
            },
            {
                "article": "第十条",
                "title": "直接费用范围",
                "explanation": "直接费用按设备费、业务费、劳务费管理；差旅交通与住宿属于业务费。",
                "check_kind": "reference",
                "severity": "info",
            },
            {
                "article": "第十五条（五）",
                "title": "禁止支付罚款等",
                "explanation": "严禁使用项目经费支付罚款、捐款、赞助等；关键词命中仅提示人工核对。",
                "check_kind": "keyword_review",
                "config": {"keywords": ["罚款", "捐款", "赞助"]},
                "severity": "warning",
            },
        ),
    ),
)

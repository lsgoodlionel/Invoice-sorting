"""把核验过的原文 PDF 和规则幂等导入账套。同步只读内置规则，保留启停状态和自建制度。"""

import hashlib
import shutil
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from invoice_sorting.config import POLICIES_DIRNAME, Settings
from invoice_sorting.db.models import PolicyDocument, PolicyRule
from invoice_sorting.policies.catalog import BUILTIN_POLICIES

DATA_DIR = Path(__file__).resolve().parent / "data"


def policy_root(settings: Settings) -> Path:
    return settings.data_dir / POLICIES_DIRNAME


def seed_policies(session: Session, settings: Settings) -> None:
    root = policy_root(settings)
    root.mkdir(parents=True, exist_ok=True)
    changed = False
    for spec in BUILTIN_POLICIES:
        source = DATA_DIR / spec.filename
        if not source.is_file() or source.read_bytes()[:5] != b"%PDF-":
            raise RuntimeError(f"内置管理制度 PDF 缺失或损坏：{spec.filename}")
        target = root / spec.filename
        if not target.exists():
            shutil.copyfile(source, target)
        with target.open("rb") as handle:
            digest = hashlib.file_digest(handle, "sha256").hexdigest()
        existing = session.scalar(select(PolicyDocument).where(PolicyDocument.code == spec.code))
        if existing is not None:
            if existing.built_in:
                by_key = {(r.article, r.title): r for r in existing.rules}
                for fields in spec.rules:
                    rule = by_key.get((fields["article"], fields["title"]))
                    if rule is None:
                        session.add(PolicyRule(document=existing, **fields))
                        changed = True
                        continue
                    for key, value in fields.items():
                        if getattr(rule, key) != value:
                            setattr(rule, key, value)
                            changed = True
            continue
        document = PolicyDocument(
            code=spec.code,
            title=spec.title,
            issuer=spec.issuer,
            level=spec.level,
            region=spec.region,
            document_no=spec.document_no,
            published_on=spec.published_on,
            effective_on=spec.effective_on,
            expires_on=spec.expires_on,
            source_url=spec.source_url,
            pdf_source_url=spec.pdf_source_url,
            file_path=spec.filename,
            sha256=digest,
            summary=spec.summary,
            built_in=True,
            active=True,
        )
        session.add(document)
        for rule in spec.rules:
            session.add(PolicyRule(document=document, **rule))
        changed = True
    if changed:
        session.commit()

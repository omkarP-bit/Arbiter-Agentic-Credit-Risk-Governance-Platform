"""Writes an immutable, append-only audit row for every governance decision.

Two sinks, both fail-open:

* **Local JSONL** (``AUDIT_LOG_PATH``, default ``data/audit/audit_log.jsonl``) —
  always written, so the dashboard and offline development work without any
  external service.
* **Supabase** ``audit_log`` table — written when credentials are configured;
  a Supabase outage is logged and never breaks the governance pipeline.
"""

from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

DEFAULT_AUDIT_LOG_PATH = Path("data/audit/audit_log.jsonl")


def _local_path() -> Path:
    return Path(os.environ.get("AUDIT_LOG_PATH") or DEFAULT_AUDIT_LOG_PATH)


def _append_local(payload: dict[str, Any]) -> None:
    """Append one JSON line to the local audit log (best effort)."""
    try:
        path = _local_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(payload, default=str) + "\n")
        logger.info("Audit log appended locally at %s", path)
    except Exception as exc:  # never break governance on a disk error
        logger.warning("Local audit log write failed: %s", exc)


def log_decision(
    evidence: object,
    decision: str,
    rationale: str,
    *,
    supabase_url: str | None = None,
    supabase_key: str | None = None,
) -> None:
    """Persist a governance decision record.

    Args:
        evidence:      An :class:`~src.governance.evidence.EvidenceBundle` (or any
                       object with a ``model_dump()`` method / plain dict).
        decision:      The agent's final decision (``"promote"``, ``"reject"``,
                       or ``"human_review"``).
        rationale:     LLM-generated plain-English rationale.
        supabase_url:  Override for the Supabase URL (defaults to
                       ``Settings.supabase_url`` from env).
        supabase_key:  Override for the Supabase anon key (defaults to
                       ``Settings.supabase_key`` from env).
    """
    evidence_dump: dict[str, Any] = {}
    if hasattr(evidence, "model_dump"):
        evidence_dump = evidence.model_dump()
    elif isinstance(evidence, dict):
        evidence_dump = evidence

    payload = {
        "evidence": evidence_dump,
        "decision": decision,
        "rationale": rationale,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    # Sink 1: local JSONL — always available to the dashboard.
    _append_local(payload)

    # Sink 2: Supabase — optional, fail-open.
    if supabase_url is None or supabase_key is None:
        try:
            from src.config import get_settings

            settings = get_settings()
            supabase_url = supabase_url or settings.supabase_url
            supabase_key = supabase_key or settings.supabase_key
        except Exception as exc:
            logger.warning("Supabase credentials unavailable — local log only: %s", exc)
            return

    try:
        from supabase import create_client  # type: ignore[attr-defined]

        client = create_client(supabase_url, supabase_key)
        logger.info("Audit log insert — decision=%s", decision)
        client.table("audit_log").insert(payload).execute()
        logger.info("Audit log insert complete.")
    except Exception as exc:
        # New-style Supabase publishable keys (sb_publishable_…) are rejected by
        # older supabase-py clients, but PostgREST accepts them directly.
        if _insert_via_rest(supabase_url, supabase_key, payload):
            logger.info("Audit log insert complete (PostgREST fallback).")
        else:
            logger.warning("Supabase audit insert failed (local log kept): %s", exc)


def _insert_via_rest(url: str, key: str, payload: dict[str, Any]) -> bool:
    """POST one row to PostgREST without supabase-py (publishable-key support)."""
    import urllib.request

    request = urllib.request.Request(
        f"{url.rstrip('/')}/rest/v1/audit_log",
        data=json.dumps(payload, default=str).encode("utf-8"),
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return 200 <= response.status < 300
    except Exception as exc:
        logger.warning("PostgREST audit insert failed: %s", exc)
        return False

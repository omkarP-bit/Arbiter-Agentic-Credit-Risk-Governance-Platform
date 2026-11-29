"""Slack-style webhook notifications via stdlib urllib (MLOps Plan v2, Phase 4).

Design rules:
* no httpx / asyncio — synchronous urllib avoids event-loop issues inside
  FastAPI routes and Prefect flows alike;
* fail-open — a notification failure is logged, never raised, so Slack can
  never break serving, training or alert handling;
* disabled when ``SLACK_WEBHOOK_URL`` is unset (dry-run log instead).
"""

from __future__ import annotations

import json
import logging
import os
import urllib.request

logger = logging.getLogger(__name__)


def notify(text: str) -> None:
    """Post *text* to the Slack webhook configured via ``SLACK_WEBHOOK_URL``.

    No-op (dry-run log) when the env var is absent; any transport error is
    swallowed with a warning.
    """
    url = os.environ.get("SLACK_WEBHOOK_URL", "")
    if not url:
        logger.info("notification (dry-run): %s", text)
        return
    try:
        req = urllib.request.Request(  # noqa: S310 — URL comes from operator config
            url,
            data=json.dumps({"text": text}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5) as resp:  # noqa: S310
            logger.info("notification sent (status=%s)", getattr(resp, "status", "unknown"))
    except Exception as exc:
        logger.warning("slack notification failed: %s", exc)


def notify_governance_decision(decision: str, model_id: str, rationale: str) -> None:
    """Send a one-line summary of a governance verdict (Promote/Reject/Review)."""
    notify(f"[Arbiter] {decision.upper()} — {model_id}: {rationale}")

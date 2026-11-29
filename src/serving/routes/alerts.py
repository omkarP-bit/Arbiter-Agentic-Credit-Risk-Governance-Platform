"""POST /alerts — receives Prometheus Alertmanager webhooks (MLOps Plan v2, Phase 4).

Alertmanager posts a single object::

    {"status": "firing", "alerts": [{"status": ..., "labels": {...},
                                      "annotations": {...}}, ...]}

Pipeline per alert (each step isolated so one failure never blocks the rest):

1. ``handle_alert``      — existing rollback policy (src/monitoring/incident.py)
2. ``log_decision``      — incident row in the Supabase audit_log
3. ``notify``            — Slack webhook

Auth: ``?token=`` must match the ``ALERT_WEBHOOK_TOKEN`` env var
(default ``dev-alert-token``, matching observability/alertmanager/alertmanager.yml).

Contract: always HTTP 200 once the token is valid — internal failures are
logged, never propagated (otherwise Alertmanager retry-loops forever).
"""

from __future__ import annotations

import logging
import os

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict

from src.audit.logger import log_decision
from src.monitoring.incident import handle_alert
from src.monitoring.notifier import notify

logger = logging.getLogger(__name__)

router = APIRouter(tags=["alerts"])

_DEFAULT_TOKEN = "dev-alert-token"


class AlertmanagerAlert(BaseModel):
    """One alert inside the Alertmanager webhook payload (extra fields allowed)."""

    model_config = ConfigDict(extra="allow")

    status: str = ""
    labels: dict[str, str] = {}
    annotations: dict[str, str] = {}


class AlertmanagerWebhook(BaseModel):
    """The full Alertmanager webhook body."""

    model_config = ConfigDict(extra="allow")

    status: str = ""
    alerts: list[AlertmanagerAlert] = []


@router.post("/alerts")
async def receive_alerts(payload: AlertmanagerWebhook, request: Request) -> dict[str, int]:
    """Ingest an Alertmanager webhook; returns ``{"received": n}``."""
    expected = os.environ.get("ALERT_WEBHOOK_TOKEN", _DEFAULT_TOKEN)
    if request.query_params.get("token") != expected:
        raise HTTPException(status_code=401, detail="invalid token")

    for alert in payload.alerts:
        alertname = alert.labels.get("alertname", "unknown")
        summary = alert.annotations.get("summary", alertname)
        dumped = alert.model_dump()

        # 1. Existing rollback policy (HighErrorRate / FairnessDrift → rollback).
        try:
            handle_alert(dumped)
        except Exception:
            logger.exception("handle_alert failed for %s", alertname)

        # 2. Immutable incident row in the audit log.
        try:
            log_decision(
                evidence={
                    "kind": "incident",
                    "alertname": alertname,
                    "summary": summary,
                    "labels": alert.labels,
                    "status": alert.status,
                },
                decision="incident",
                rationale=summary,
            )
        except Exception:
            logger.exception("audit incident write failed for %s", alertname)

        # 3. Slack notification (itself fail-open).
        try:
            notify(f"[Arbiter] ALERT {alertname}: {summary}")
        except Exception:
            logger.exception("slack notify failed for %s", alertname)

        logger.info("Alert ingested — alertname=%s status=%s", alertname, alert.status)

    return {"received": len(payload.alerts)}

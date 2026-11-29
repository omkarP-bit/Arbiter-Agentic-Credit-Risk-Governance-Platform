"""Tests for the Phase 4 alert webhook route and Slack notifier.

- POST /alerts — token auth, Alertmanager {"alerts": [...]} payload handling,
  per-alert isolation (internal errors never bubble), always-200 contract
- notifier — stdlib urllib, dry-run without SLACK_WEBHOOK_URL, failures swallowed

No test makes a real network call.
"""

from __future__ import annotations

import os
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from src.serving.main import app

ALERT_BODY = {
    "status": "firing",
    "alerts": [
        {
            "status": "firing",
            "labels": {"alertname": "ArbiterModelDrift", "severity": "critical"},
            "annotations": {"summary": "Model drift score above 0.3"},
        }
    ],
}


@pytest.fixture()
def client() -> TestClient:
    """TestClient with the real app (lifespan runs; model load failure is caught)."""
    with TestClient(app) as c:
        yield c


# ============================================================================
# POST /alerts — auth
# ============================================================================


class TestAlertsAuth:
    def test_missing_token_rejected(self, client: TestClient) -> None:
        resp = client.post("/alerts", json=ALERT_BODY)
        assert resp.status_code == 401

    def test_wrong_token_rejected(self, client: TestClient) -> None:
        resp = client.post("/alerts?token=nope", json=ALERT_BODY)
        assert resp.status_code == 401

    def test_default_token_accepted(self, client: TestClient) -> None:
        with (
            patch("src.serving.routes.alerts.handle_alert"),
            patch("src.serving.routes.alerts.log_decision"),
            patch("src.serving.routes.alerts.notify"),
        ):
            resp = client.post("/alerts?token=dev-alert-token", json=ALERT_BODY)
        assert resp.status_code == 200

    def test_custom_token_from_env(
        self, client: TestClient, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("ALERT_WEBHOOK_TOKEN", "custom-secret")
        with (
            patch("src.serving.routes.alerts.handle_alert"),
            patch("src.serving.routes.alerts.log_decision"),
            patch("src.serving.routes.alerts.notify"),
        ):
            ok = client.post("/alerts?token=custom-secret", json=ALERT_BODY)
            bad = client.post("/alerts?token=dev-alert-token", json=ALERT_BODY)
        assert ok.status_code == 200
        assert bad.status_code == 401


# ============================================================================
# POST /alerts — ingestion pipeline
# ============================================================================


class TestAlertsIngest:
    def test_one_alert_runs_all_three_hooks(self, client: TestClient) -> None:
        with (
            patch("src.serving.routes.alerts.handle_alert") as mock_rb,
            patch("src.serving.routes.alerts.log_decision") as mock_audit,
            patch("src.serving.routes.alerts.notify") as mock_slack,
        ):
            resp = client.post("/alerts?token=dev-alert-token", json=ALERT_BODY)

        assert resp.status_code == 200
        assert resp.json() == {"received": 1}
        mock_rb.assert_called_once()
        mock_audit.assert_called_once()
        mock_slack.assert_called_once()
        # Audit receives an incident decision with the alertname in evidence.
        assert mock_audit.call_args.kwargs["decision"] == "incident"
        assert mock_audit.call_args.kwargs["evidence"]["alertname"] == "ArbiterModelDrift"
        # Slack receives a one-line summary.
        assert "ArbiterModelDrift" in mock_slack.call_args.args[0]

    def test_empty_alerts_list_returns_zero(self, client: TestClient) -> None:
        with (
            patch("src.serving.routes.alerts.handle_alert") as mock_rb,
            patch("src.serving.routes.alerts.log_decision"),
            patch("src.serving.routes.alerts.notify"),
        ):
            resp = client.post(
                "/alerts?token=dev-alert-token", json={"status": "resolved", "alerts": []}
            )
        assert resp.status_code == 200
        assert resp.json() == {"received": 0}
        mock_rb.assert_not_called()

    def test_internal_failure_still_returns_200(self, client: TestClient) -> None:
        """Audit blowing up must not fail the webhook (else Alertmanager retry-loops)."""
        with (
            patch("src.serving.routes.alerts.handle_alert"),
            patch(
                "src.serving.routes.alerts.log_decision",
                side_effect=RuntimeError("supabase down"),
            ),
            patch("src.serving.routes.alerts.notify") as mock_slack,
        ):
            resp = client.post("/alerts?token=dev-alert-token", json=ALERT_BODY)
        assert resp.status_code == 200
        assert resp.json() == {"received": 1}
        # The other hooks still ran despite the audit failure.
        mock_slack.assert_called_once()

    def test_handle_alert_failure_still_returns_200(self, client: TestClient) -> None:
        with (
            patch(
                "src.serving.routes.alerts.handle_alert",
                side_effect=FileNotFoundError("kubectl missing"),
            ),
            patch("src.serving.routes.alerts.log_decision"),
            patch("src.serving.routes.alerts.notify"),
        ):
            resp = client.post("/alerts?token=dev-alert-token", json=ALERT_BODY)
        assert resp.status_code == 200


# ============================================================================
# notifier.py — stdlib urllib, fail-open
# ============================================================================


class TestNotifier:
    def test_dry_run_without_url_makes_no_request(self) -> None:
        from src.monitoring.notifier import notify

        with (
            patch.dict(os.environ, {"SLACK_WEBHOOK_URL": ""}),
            patch("src.monitoring.notifier.urllib.request.urlopen") as mock_open,
        ):
            notify("hello")  # must not raise
        mock_open.assert_not_called()

    def test_posts_json_when_url_set(self) -> None:
        from src.monitoring.notifier import notify

        with (
            patch.dict(os.environ, {"SLACK_WEBHOOK_URL": "https://hooks.example/x"}),
            patch("src.monitoring.notifier.urllib.request.urlopen") as mock_open,
        ):
            notify("hello")
        mock_open.assert_called_once()
        req = mock_open.call_args.args[0]
        assert req.full_url == "https://hooks.example/x"
        assert req.data == b'{"text": "hello"}'

    def test_transport_failure_is_swallowed(self) -> None:
        from src.monitoring.notifier import notify

        with (
            patch.dict(os.environ, {"SLACK_WEBHOOK_URL": "https://hooks.example/x"}),
            patch(
                "src.monitoring.notifier.urllib.request.urlopen",
                side_effect=OSError("network down"),
            ),
        ):
            notify("hello")  # must not raise

    def test_governance_decision_message_format(self) -> None:
        from src.monitoring.notifier import notify_governance_decision

        with patch("src.monitoring.notifier.notify") as mock_notify:
            notify_governance_decision("promote", "credit_v7", "All thresholds met.")
        mock_notify.assert_called_once_with("[Arbiter] PROMOTE — credit_v7: All thresholds met.")

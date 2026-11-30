"""Degraded-mode serving tests: model/explainer unavailable → 503, not 500.

The lifespan is deliberately fail-open (the API still starts when MLflow is
unreachable), so the routes must translate missing state into 503 responses.
"""

from __future__ import annotations

from collections.abc import Iterator
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from src.serving.main import app

_FEATURES = {
    "debt_to_income": 0.25,
    "credit_utilization": 0.40,
    "num_delinquencies_24mo": 1,
    "employment_length_years": 5.0,
    "loan_to_value": 0.75,
}


@pytest.fixture()
def degraded_client() -> Iterator[TestClient]:
    """A client whose model and explainer failed to load."""
    with (
        patch("mlflow.sklearn.load_model", side_effect=RuntimeError("registry down")),
        patch(
            "src.serving.routes.predict.get_online_features",
            new=AsyncMock(return_value=_FEATURES),
        ),
        patch(
            "src.serving.routes.explain.get_online_features",
            new=AsyncMock(return_value=_FEATURES),
        ),
        TestClient(app) as client,
    ):
        app.state.model = None
        app.state.explainer = None
        yield client


class TestDegradedMode:
    def test_predict_without_model_returns_503(self, degraded_client: TestClient) -> None:
        resp = degraded_client.post("/predict", json={"applicant_id": "A001"})
        assert resp.status_code == 503
        assert "model unavailable" in resp.json()["detail"].lower()

    def test_explain_without_explainer_returns_503(self, degraded_client: TestClient) -> None:
        resp = degraded_client.post("/explain", json={"applicant_id": "A001"})
        assert resp.status_code == 503
        assert "explainer unavailable" in resp.json()["detail"].lower()

    def test_health_still_ok(self, degraded_client: TestClient) -> None:
        resp = degraded_client.get("/health")
        assert resp.status_code == 200

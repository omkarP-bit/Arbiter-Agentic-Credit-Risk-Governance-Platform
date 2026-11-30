"""Tests for the MLflow registry helpers (no real MLflow server).

- register_model ensures the registered model exists before creating a version
  (MLflow 2.19 does not auto-create it) and tolerates "already exists"
- transition_stage forwards the requested stage
"""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest
from mlflow.exceptions import MlflowException

from src.training.registry import register_model, transition_stage


class TestRegisterModel:
    def test_creates_registered_model_then_version(self) -> None:
        client = MagicMock()
        client.create_model_version.return_value = MagicMock(version="3")

        with patch("src.training.registry.MlflowClient", return_value=client):
            model_version = register_model("run_1", "credit_champion")

        client.create_registered_model.assert_called_once_with("credit_champion")
        client.create_model_version.assert_called_once_with(
            name="credit_champion",
            source="runs:/run_1/model",
            run_id="run_1",
        )
        assert model_version.version == "3"

    def test_existing_registered_model_is_tolerated(self) -> None:
        client = MagicMock()
        client.create_registered_model.side_effect = MlflowException(
            "RESOURCE_ALREADY_EXISTS: Registered Model already exists"
        )
        client.create_model_version.return_value = MagicMock(version="7")

        with patch("src.training.registry.MlflowClient", return_value=client):
            model_version = register_model("run_2", "credit_champion")

        client.create_model_version.assert_called_once()
        assert model_version.version == "7"

    def test_other_mlflow_errors_propagate(self) -> None:
        client = MagicMock()
        client.create_registered_model.side_effect = MlflowException(
            "PERMISSION_DENIED: not allowed"
        )

        with (
            patch("src.training.registry.MlflowClient", return_value=client),
            pytest.raises(MlflowException),
        ):
            register_model("run_3", "credit_champion")


class TestTransitionStage:
    def test_forwards_stage(self) -> None:
        client = MagicMock()
        with patch("src.training.registry.MlflowClient", return_value=client):
            transition_stage("credit_champion", 3, "Production")

        client.transition_model_version_stage.assert_called_once_with(
            name="credit_champion", version=3, stage="Production"
        )

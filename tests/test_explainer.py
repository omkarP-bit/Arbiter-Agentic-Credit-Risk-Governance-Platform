"""Tests for SHAP explainer selection (linear vs tree vs unsupported)."""

from __future__ import annotations

import numpy as np
import pytest
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression

from src.serving.explainer import build_explainer


def _data() -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(0)
    X = rng.random((40, 3))
    y = (X[:, 0] + X[:, 1] > 1.0).astype(int)
    return X, y


class TestBuildExplainer:
    def test_logistic_regression_uses_linear_explainer(self) -> None:
        X, y = _data()
        model = LogisticRegression(max_iter=200).fit(X, y)

        explainer = build_explainer(model)

        assert type(explainer).__name__ == "LinearExplainer"
        values = np.asarray(explainer.shap_values(X[:1]))
        assert 3 in values.shape  # one SHAP value per feature

    def test_random_forest_uses_tree_explainer(self) -> None:
        X, y = _data()
        model = RandomForestClassifier(n_estimators=5, random_state=0).fit(X, y)

        explainer = build_explainer(model)

        assert type(explainer).__name__ == "TreeExplainer"
        values = np.asarray(explainer.shap_values(X[:1]))
        assert 3 in values.shape

    def test_unsupported_model_without_features_raises(self) -> None:
        class _Opaque:
            def __call__(self, X: object) -> np.ndarray:
                return np.zeros(len(X))  # type: ignore[arg-type]

        with pytest.raises(ValueError):
            build_explainer(_Opaque())


@pytest.mark.parametrize("model_name", ["LogisticRegression", "RandomForestClassifier"])
def test_explainer_shap_values_are_finite(model_name: str) -> None:
    X, y = _data()
    model = (
        LogisticRegression(max_iter=200)
        if model_name == "LogisticRegression"
        else RandomForestClassifier(n_estimators=5, random_state=0)
    ).fit(X, y)

    explainer = build_explainer(model)
    values = np.asarray(explainer.shap_values(X[:1]))

    assert np.isfinite(values).all()

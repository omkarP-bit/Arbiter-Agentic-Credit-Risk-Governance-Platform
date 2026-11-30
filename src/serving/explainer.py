"""Loads and caches a SHAP explainer bound to the current production model.

The explainer family is chosen from the model type:

* tree ensembles (XGBoost, LightGBM, sklearn forests/boosting) → ``TreeExplainer``
* linear models (logistic regression)                        → ``LinearExplainer``
* any other estimator exposing ``n_features_in_``            → generic ``Explainer``

Usage::

    from src.serving.explainer import build_explainer

    explainer = build_explainer(loaded_sklearn_model)
    shap_values = explainer.shap_values(feature_matrix)
"""

from __future__ import annotations

import logging
from typing import Any

import numpy as np

logger = logging.getLogger(__name__)

# Model families each explainer understands, matched by class-name prefix so we
# do not need to import xgboost/lightgbm submodules eagerly.
_TREE_PREFIXES = (
    "XGB",
    "LGBM",
    "DecisionTree",
    "RandomForest",
    "ExtraTree",
    "ExtraTrees",
    "GradientBoosting",
    "HistGradientBoosting",
    "AdaBoost",
    "CatBoost",
)
_LINEAR_PREFIXES = ("LogisticRegression", "LinearRegression", "Ridge", "Lasso", "ElasticNet")


def _is_tree_model(model: Any) -> bool:
    name = type(model).__name__
    return any(name.startswith(prefix) for prefix in _TREE_PREFIXES)


def _is_linear_model(model: Any) -> bool:
    name = type(model).__name__
    return any(name.startswith(prefix) for prefix in _LINEAR_PREFIXES)


def _zero_masker(n_features: int) -> Any:
    """Background sample at the origin — deterministic and dependency-free."""
    import shap

    return shap.maskers.Independent(np.zeros((1, n_features)), max_samples=1)


def build_explainer(model: Any) -> Any:
    """Create the appropriate SHAP explainer for *model*.

    Args:
        model: A fitted sklearn-compatible estimator.

    Returns:
        A SHAP explainer instance ready for ``shap_values()`` calls.

    Raises:
        ImportError: If the ``shap`` package is not installed.
        ValueError: If the model type is not supported and exposes no
            ``n_features_in_`` to build a background sample from.
    """
    import shap

    n_features = int(getattr(model, "n_features_in_", 0) or 0)

    if _is_tree_model(model):
        explainer = shap.TreeExplainer(model)
        kind = "TreeExplainer"
    elif _is_linear_model(model):
        explainer = shap.LinearExplainer(model, _zero_masker(n_features))
        kind = "LinearExplainer"
    elif n_features:
        explainer = shap.Explainer(model, _zero_masker(n_features))
        kind = "Explainer"
    else:
        raise ValueError(f"No SHAP explainer available for model type {type(model).__name__}")

    logger.info("SHAP %s built for model type=%s", kind, type(model).__name__)
    return explainer

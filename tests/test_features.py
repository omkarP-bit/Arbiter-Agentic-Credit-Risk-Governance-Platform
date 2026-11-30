"""Tests for the feature layer (Phase 2, reworked: no Feast, no Redis).

Covers:
- src/features/transformations.py — pure-function unit tests + edge cases
- src/features/online_store.py — file-backed snapshot reads, TTL cache, errors
- src/features/materialize.py — latest-row snapshot writing
- src/features/feature_repo.py — canonical schema ↔ serving consistency
"""

from __future__ import annotations

from pathlib import Path
from unittest.mock import MagicMock, patch

import pandas as pd
import pytest

from src.features.feature_repo import ENTITY_KEY, FEATURE_NAMES
from src.features.materialize import materialize_features
from src.features.online_store import clear_cache, get_online_features
from src.features.transformations import (
    compute_credit_utilization,
    compute_debt_to_income,
    compute_employment_length_years,
    compute_loan_to_value,
    compute_num_delinquencies_24mo,
)

# ============================================================================
# transformations.py
# ============================================================================


class TestComputeDebtToIncome:
    def test_normal_case(self) -> None:
        assert compute_debt_to_income(1500, 5000) == pytest.approx(0.3)

    def test_zero_income_returns_none(self) -> None:
        assert compute_debt_to_income(1500, 0) is None

    def test_negative_income_returns_none(self) -> None:
        assert compute_debt_to_income(1500, -1000) is None

    def test_zero_debt(self) -> None:
        assert compute_debt_to_income(0, 5000) == pytest.approx(0.0)


class TestComputeCreditUtilization:
    def test_normal_case(self) -> None:
        assert compute_credit_utilization(3000, 10000) == pytest.approx(0.3)

    def test_zero_limit_returns_none(self) -> None:
        assert compute_credit_utilization(3000, 0) is None

    def test_negative_limit_returns_none(self) -> None:
        assert compute_credit_utilization(3000, -5000) is None

    def test_over_limit(self) -> None:
        assert compute_credit_utilization(12000, 10000) == pytest.approx(1.2)


class TestComputeNumDelinquencies24Mo:
    def test_normal(self) -> None:
        assert compute_num_delinquencies_24mo(3) == 3

    def test_zero(self) -> None:
        assert compute_num_delinquencies_24mo(0) == 0

    def test_negative_clamped_to_zero(self) -> None:
        assert compute_num_delinquencies_24mo(-5) == 0


class TestComputeEmploymentLengthYears:
    def test_normal(self) -> None:
        assert compute_employment_length_years(36) == pytest.approx(3.0)

    def test_zero(self) -> None:
        assert compute_employment_length_years(0) == pytest.approx(0.0)

    def test_negative_returns_none(self) -> None:
        assert compute_employment_length_years(-12) is None


class TestComputeLoanToValue:
    def test_normal(self) -> None:
        assert compute_loan_to_value(200_000, 250_000) == pytest.approx(0.8)

    def test_zero_collateral_returns_none(self) -> None:
        assert compute_loan_to_value(200_000, 0) is None

    def test_negative_collateral_returns_none(self) -> None:
        assert compute_loan_to_value(200_000, -100_000) is None


# ============================================================================
# online_store.py — file-backed snapshot
# ============================================================================


def _write_snapshot(path: Path, rows: list[dict[str, object]]) -> None:
    pd.DataFrame(rows).to_parquet(path, index=False)


class TestOnlineStore:
    @pytest.mark.asyncio
    async def test_returns_requested_features(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        path = tmp_path / "snapshot.parquet"
        _write_snapshot(
            path,
            [
                {"applicant_id": "A001", "debt_to_income": 0.25, "credit_utilization": 0.4},
                {"applicant_id": "A002", "debt_to_income": 0.5, "credit_utilization": 0.1},
            ],
        )
        monkeypatch.setenv("ONLINE_FEATURES_PATH", str(path))
        clear_cache()

        result = await get_online_features("A001", ["credit_features:debt_to_income"])

        assert result == {"debt_to_income": 0.25}
        clear_cache()

    @pytest.mark.asyncio
    async def test_cache_hit_skips_store_reload(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Second call within TTL should not reload the snapshot."""
        path = tmp_path / "snapshot.parquet"
        _write_snapshot(path, [{"applicant_id": "A001", "debt_to_income": 0.25}])
        monkeypatch.setenv("ONLINE_FEATURES_PATH", str(path))
        clear_cache()
        fake_load = MagicMock(return_value={"A001": {"debt_to_income": 0.25}})

        with patch("src.features.online_store._load_store", fake_load):
            r1 = await get_online_features("A001", ["credit_features:debt_to_income"], ttl_s=60)
            r2 = await get_online_features("A001", ["credit_features:debt_to_income"], ttl_s=60)

        assert r1 == r2 == {"debt_to_income": 0.25}
        assert fake_load.call_count == 1
        clear_cache()

    @pytest.mark.asyncio
    async def test_unknown_applicant_raises_keyerror(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        path = tmp_path / "snapshot.parquet"
        _write_snapshot(path, [{"applicant_id": "A001", "debt_to_income": 0.25}])
        monkeypatch.setenv("ONLINE_FEATURES_PATH", str(path))
        clear_cache()

        with pytest.raises(KeyError):
            await get_online_features("MISSING", ["credit_features:debt_to_income"])
        clear_cache()

    @pytest.mark.asyncio
    async def test_missing_snapshot_raises_runtimeerror(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("ONLINE_FEATURES_PATH", str(tmp_path / "nope.parquet"))
        clear_cache()

        with pytest.raises(RuntimeError):
            await get_online_features("A001", ["credit_features:debt_to_income"])
        clear_cache()


# ============================================================================
# materialize.py
# ============================================================================


class TestMaterialize:
    def test_writes_latest_row_per_applicant(self, tmp_path: Path) -> None:
        df = pd.DataFrame(
            {
                "applicant_id": ["A1", "A1", "A2"],
                "as_of_date": pd.to_datetime(["2024-01-01", "2024-03-01", "2024-02-01"]),
                **{name: [1.0, 2.0, 3.0] for name in FEATURE_NAMES},
            }
        )
        out = tmp_path / "snapshot.parquet"

        written = materialize_features(df, output_path=out)

        assert written == 2
        snap = pd.read_parquet(out)
        assert set(snap[ENTITY_KEY]) == {"A1", "A2"}
        latest = snap.loc[snap[ENTITY_KEY] == "A1"].iloc[0]
        assert latest["debt_to_income"] == 2.0  # the 2024-03-01 row wins

    def test_missing_feature_column_raises(self, tmp_path: Path) -> None:
        with pytest.raises(ValueError):
            materialize_features(
                pd.DataFrame({"applicant_id": ["A1"]}),
                output_path=tmp_path / "x.parquet",
            )

    def test_empty_frame_returns_zero(self) -> None:
        df = pd.DataFrame(columns=[ENTITY_KEY, *FEATURE_NAMES])
        assert materialize_features(df) == 0


# ============================================================================
# feature_repo.py — canonical schema
# ============================================================================


class TestFeatureSchema:
    def test_feature_names_and_order(self) -> None:
        assert FEATURE_NAMES == [
            "debt_to_income",
            "credit_utilization",
            "num_delinquencies_24mo",
            "employment_length_years",
            "loan_to_value",
        ]

    def test_serving_refs_match_schema(self) -> None:
        """The serving layer must request exactly the canonical features."""
        from src.serving.routes.predict import FEATURE_REFS

        assert [ref.split(":", 1)[1] for ref in FEATURE_REFS] == FEATURE_NAMES

#!/usr/bin/env bash
# Start every Arbiter process inside the single container.
set -Eeuo pipefail

cd /app

export MLFLOW_TRACKING_URI="${MLFLOW_TRACKING_URI:-http://127.0.0.1:5000}"
export MLFLOW_BACKEND_STORE_URI="${MLFLOW_BACKEND_STORE_URI:-sqlite:////app/mlflow/mlflow.db}"
export MLFLOW_DEFAULT_ARTIFACT_ROOT="${MLFLOW_DEFAULT_ARTIFACT_ROOT:-/app/mlflow/artifacts}"
export ARBITER_DATA_DIR="${ARBITER_DATA_DIR:-/app/data}"
export PYTHONUNBUFFERED=1

mkdir -p "$ARBITER_DATA_DIR" /app/mlflow/artifacts

PIDS=()
log() { printf '[arbiter] %s\n' "$*"; }

cleanup() {
  trap - SIGTERM SIGINT EXIT
  if ((${#PIDS[@]})); then
    kill "${PIDS[@]}" 2>/dev/null || true
    wait || true
  fi
}
trap cleanup SIGTERM SIGINT EXIT

# ── 1. MLflow tracking server / registry ─────────────────────────────────────
log "starting MLflow on :5000"
python -m mlflow server \
  --backend-store-uri "$MLFLOW_BACKEND_STORE_URI" \
  --default-artifact-root "$MLFLOW_DEFAULT_ARTIFACT_ROOT" \
  --host 0.0.0.0 \
  --port 5000 &
PIDS+=($!)

log "waiting for MLflow …"
for attempt in $(seq 1 90); do
  if curl -fsS http://127.0.0.1:5000/health >/dev/null 2>&1; then
    break
  fi
  if [ "$attempt" -eq 90 ]; then
    log "MLflow did not become ready — aborting"
    exit 1
  fi
  sleep 1
done
log "MLflow ready"

# ── 2. First-run bootstrap ───────────────────────────────────────────────────
has_production_model() {
  python - <<'PY'
import sys

from mlflow.tracking import MlflowClient

try:
    versions = MlflowClient().get_latest_versions("credit_champion", stages=["Production"])
except Exception:
    versions = []
sys.exit(0 if versions else 1)
PY
}

if has_production_model; then
  log "existing credit_champion/Production found — skipping bootstrap"
else
  log "fresh registry — training and registering the seed champion"
  python scripts/bootstrap_local.py

  pipeline_args=()
  if [[ "${GROQ_API_KEY:-}" != gsk_* || "${GROQ_API_KEY}" == *your* ]]; then
    pipeline_args+=(--skip-agent)
  fi
  python scripts/run_pipeline.py "${pipeline_args[@]}"
fi

# ── 3. API + dashboard ───────────────────────────────────────────────────────
log "starting API on :8000"
python -m uvicorn src.serving.main:app --host 0.0.0.0 --port 8000 &
PIDS+=($!)

log "starting dashboard on :3000"
HOSTNAME=0.0.0.0 PORT=3000 node /app/dashboard/server.js &
PIDS+=($!)

log "ready — dashboard http://localhost:3000 | API http://localhost:8000 | MLflow http://localhost:5000"

wait -n
log "a service exited — shutting the container down"
exit 1

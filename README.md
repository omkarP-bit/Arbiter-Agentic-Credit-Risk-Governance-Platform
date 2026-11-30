# Arbiter — Agentic Credit-Risk Governance Platform

*Architecture — Autonomous + Human-in-the-Loop Model Lifecycle Governance*

An explainable credit-risk MLOps platform where model promotion is gated by an autonomous governance agent, not a human eyeballing a metrics dashboard.

Every retrain produces one or more candidate models. Before any candidate can reach production, the **Arbiter Agent Orchestrator** collects evidence, reasons over policy rules, investigates anomalies, and routes each candidate down one of three verdicts — **Promote**, **Reject**, or **Human Review** — generating a plain-English, auditable governance rationale for every decision. This mirrors how banks (Goldman Sachs, JPMorgan, Morgan Stanley, Barclays) actually govern models in production under formal Model Risk Management frameworks.


## Why this exists

Most "MLOps portfolio projects" stop at: train a model, wrap it in an API, add a Grafana dashboard. That proves you can deploy a model — it doesn't prove you can be trusted to deploy one in a regulated environment, where accuracy alone is never sufficient grounds for shipping.

Arbiter adds the layer that actually determines production-readiness in finance: data governance, drift-aware retraining, fairness/calibration auditing, and a governed, auditable promotion decision — with an agent generating the rationale a compliance reviewer would otherwise have to write by hand.

## Architecture

Arbiter runs as a single cluster with one ingestion gateway, one central orchestrator, three parallel governance paths, a convergence/arbitration stage, and a progressive deployment engine — wrapped in two cross-cutting panels that run continuously.

```
DATA SOURCES ──HTTPS/TLS──▶ INGESTION GATEWAY ──▶ ARBITER AGENT ORCHESTRATOR
                                                            │
                    ┌───────────────────────────┬───────────────────────────┐
                    ▼                           ▼                           ▼
          DATA & HEALTH PATH           MODEL LIFECYCLE PATH        GOVERNANCE & POLICY PATH
          ─────────────────           ────────────────────        ──────────────────────
          Data Governance Engine      Retraining Engine            Governance Policy Engine
          (schema/quality → outlier   (dataset construction →      (performance & fairness
          & dup checks → quarantine   recency weighting/class      rules → hard constraints
          or version snapshot)        balance → leakage check      → pass/fail/review state)
                    │                 & split)                              │
                    ▼                           │                           ▼
          Drift & Data Health Engine            ▼                 Human Governance Review
          (baseline vs prod compare →  Model Training & Registry   (reviewer dashboard →
          feature/population drift →   (feature engineering →      metrics/policy eval →
          persistence & retrain        train candidate → package   manual approve/reject)
          trigger)                     artifacts & registry)
                                                 │
                                                 ▼
                                       Model Validation Engine
                                       (fairness & calibration →
                                       champion vs candidate
                                       benchmark → validation
                                       report)
                    └───────────────────────────┴───────────────────────────┘
                                                 ▼
                    VERIFY & GROUND GOVERNANCE RATIONALE
                    (synthesizes validation metrics, drift alerts & policy rules)
                                                 ▼
                    DEPLOYMENT ENGINE
                    Staging ▶ Shadow Deployment ▶ Canary (5%→25%→100%) ▶ Production Champion
                                                 ▼
              ┌────────────────────┬───────────────────────┬─────────────────────────┐
              ▼                    ▼                        ▼                          ▼
     Production Champion   Governance Audit Reports   Human Escalate /          Quarantined /
     Model                 (.pdf / .json)              Review Queue             Rejected Artifacts

   Cross-cutting, always-on:
   • CONTINUOUS MONITORING ENGINE — live prediction health & drift, incident detection + automated rollback
   • AUDIT & GOVERNANCE LOG — immutable model lineage, Arbiter decision & rationale logs
```

### The three governance paths

| Path | Engines | Role |
|---|---|---|
| **Data & Health** | Data Governance Engine → Drift & Data Health Engine | Gates bad data at ingestion; detects population/feature drift and decides whether a shift is transient noise or a genuine retrain trigger |
| **Model Lifecycle** | Retraining Engine → Model Training & Registry → Model Validation Engine | Builds leakage-checked training sets, trains and registers candidates, and benchmarks them against fairness, calibration, and the active champion |
| **Governance & Policy** | Governance Policy Engine → Human Governance Review | Evaluates performance/fairness rules and hard constraints; routes borderline cases to a reviewer dashboard for a manual approve/reject |

All three paths feed the **arbitration stage**, where evidence is synthesized and grounded into a single governance rationale before anything is allowed near the **Deployment Engine**.

### Core components (12)

1. **Data Ingestion & Gatekeeping** — multi-source pipeline (historical, live loans, labels, policies) with strict schema validation, null/type enforcement, and standard credit-feature definitions
2. **Validation & Quarantine Flow** — missing-value/out-of-range/dedup checks; fail → quarantine & alert, pass → versioned snapshot
3. **Drift Detection & Label Maturity** — baseline-vs-production distribution shift checks, temporal persistence logic (noise vs. real shift), and label-maturity verification before retraining fires
4. **Retraining Engine** — dataset construction, recency weighting, class balancing, leakage-checked train/val/test split
5. **Model Training & Registry** — feature engineering, candidate training, artifact packaging (model weights, fitted preprocessor, feature version, training config) with full lineage
6. **Multi-Vector Model Validation** — performance (ROC-AUC, Gini, PSI), fairness (disparate impact, demographic parity), calibration (ECE, calibration curves), robustness/stress testing, champion-vs-candidate significance testing, reproducibility (deterministic seed re-execution)
7. **Arbiter Agent Reasoning** — LangGraph-orchestrated agent collects validation evidence, investigates anomalies, and generates a formal, auditable governance rationale
8. **Decision Routing** — **Promote** (safe + policy pass), **Human Review** (uncertain/borderline), **Reject** (unsafe/hard constraint fail)
9. **Progressive Deployment** — staging validation → shadow production traffic → canary rollout (5% → 25% → 100%) → production champion
10. **Incident & Rollback Loop** — continuous monitoring of live predictions, infra metrics, business impact, and fairness; automated immediate rollback to the last stable champion + retraining trigger on critical incident
11. **Immutable Audit Trail** — full lifecycle provenance: data version/snapshot hash → validation report → metrics & bias log → Arbiter rationale → human/rollback decision log, all signed
12. **Continuous Monitoring Engine** — live drift and prediction-health telemetry running in parallel with every other component

## Features

- Baseline + two candidate models (logistic regression, XGBoost, LightGBM), tracked in MLflow
- SHAP-based explanations, both offline (per-model) and online (per-prediction via API)
- Parquet-snapshot online feature store with in-memory caching (no external feature-store service)
- Fairness audit (Fairlearn) and calibration checks on every candidate before promotion is considered
- Drift monitoring (Evidently AI) with baseline-vs-production comparison and persistence logic that can trigger retraining automatically
- Agentic governance layer (LangGraph + Groq) that auto-promotes, auto-rejects, or escalates to human review with a generated rationale
- Immutable decision + lineage audit trail in Supabase
- Progressive deployment: staging → shadow → canary (5%→25%→100%) → production champion
- Automated incident detection and rollback to the last stable champion
- FastAPI serving layer with `/predict`, `/explain`, `/health`
- Dockerized, with a GitHub Actions CI/CD pipeline covering lint, typecheck, tests, a model regression gate, and image builds
- Next.js dashboard (deployed on Vercel) visualizing model cards, fairness trends, drift, and the decision log
- Data-quality HTML report (Evidently) generated for every training run — lazy-imported, fail-open
- Slack-style notifications for governance verdicts and alerts (stdlib urllib, fail-open)

## Observability

A four-container stack defined in `docker-compose.monitoring.yml`:

```bash
docker compose -f docker-compose.monitoring.yml up -d
```

| Service | Port | What it does |
|---|---|---|
| Prometheus | 9090 | Scrapes the API's `/metrics` endpoint and the Pushgateway |
| Pushgateway | 9091 | Accepts pushed training/CI metrics |
| Alertmanager | 9093 | Routes alerts → `POST /alerts?token=dev-alert-token` on the API |
| Grafana | 3002 (admin / arbiter) | Folder **Arbiter** with 3 provisioned dashboards: API Health, Score Distribution, Governance |

**4 alert rules** (`observability/prometheus/alerts.yml`): high API error rate, p95 latency > 0.5 s, model drift score > 0.3, stale production model (guarded against missing timestamps).

**Alert loop:** Prometheus rule fires → Alertmanager → `POST /alerts` (token-checked, always-200, per-hook fail-open) → incident row in the immutable audit log + automatic rollback policy for error-rate incidents + Slack notification.

Metrics exposed by the API (`src/monitoring/metrics.py`): `prediction_requests`, `prediction_errors`, `prediction_latency_seconds`, `prediction_score`, `governance_decisions`, `drift_score`, `feature_drift`, `fairness_dpd`, `promotion_duration_seconds`, `governance_last_promotion_timestamp_seconds`.

## Model Gate (CI)

`src/model_gate/gate.py` — a dependency-light regression gate (numpy/scikit-learn only) that compares a candidate against the champion and **fails the CI pipeline** on:

| Metric | Threshold |
|---|---|
| ROC-AUC drop (candidate vs champion) | > 0.01 |
| Expected Calibration Error | > 0.05 |
| Demographic parity difference | > 0.10 |

Exit codes: `0` pass · `1` regression (blocks merge) · `2` usage/config error.

Runs as the `model-gate` job in `.github/workflows/ci.yml`. Deterministic CI-parity demo:

```bash
python -m src.model_gate.gate --demo   # → PASS / REGRESSION, exit 0
```

## Tech stack

| Category | Tools |
|---|---|
| Data & versioning | DVC, GitHub |
| Experiment tracking | MLflow |
| Orchestration | GitHub Actions |
| Agent orchestration | LangGraph |
| Explainability | SHAP |
| Fairness & calibration | Fairlearn |
| Governance/reasoning agent | LangGraph, Groq |
| Serving | FastAPI, Docker |
| Audit store | Supabase (Postgres) |
| Drift monitoring | Evidently AI |
| Online feature store | Parquet snapshot + in-memory cache |
| Observability | Prometheus, Pushgateway, Alertmanager, Grafana |
| CI model gate | ruff, mypy, pytest, ECE/DPD regression gate |
| Dashboard | Next.js, Vercel |

## Quickstart

### One container (recommended)

Requires Docker Desktop only — Python, Node and MLflow are all inside the image.

```bash
git clone https://github.com/<your-username>/arbiter-credit-governance.git
cd arbiter-credit-governance
cp .env.example .env          # optional: add GROQ/SUPABASE keys, placeholders work
docker compose up --build
```

Open:

| Service | URL |
|---|---|
| Dashboard | <http://localhost:3000> |
| MLflow UI + registry | <http://localhost:5000> |
| API docs | <http://localhost:8000/docs> |

On the first start the container trains `credit_champion`, registers it in
MLflow, writes the online features + audit/drift history, and then serves the
API and dashboard. State survives restarts in the `arbiter_data` and
`arbiter_mlflow` volumes.

```bash
docker compose logs -f      # follow logs
docker compose down         # stop
docker compose down -v      # stop and wipe trained models/audit history
```

Optional monitoring (separate stack, scrapes the container's published `:8000`):

```bash
docker compose -f docker-compose.monitoring.yml up -d   # Prometheus :9090, Grafana :3002, Pushgateway :9091
```

### Local development (Python + Node on the host)

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill in GROQ_API_KEY, SUPABASE_URL, SUPABASE_KEY
docker compose -f docker-compose.dev.yml up -d mlflow   # MLflow only

python scripts/bootstrap_local.py      # dataset → train → register → materialise features
python scripts/run_pipeline.py         # evaluate champion → audit log + drift history
uvicorn src.serving.main:app --port 8000

cd dashboard && npm install && npm run dev   # http://localhost:3000
```

### Where the real data lives

| What | Where | How to see it |
|---|---|---|
| Trained models, params, metrics | MLflow | <http://localhost:5000> → *Experiments* for runs, *Models* → `credit_champion` for versions/stages |
| Training/eval dataset | `data/raw/loans.parquet` | Generated by `bootstrap_local.py` (replace with your own Parquet with the same columns) |
| Online features | `data/features/online_features.parquet` | Written after training; the serving API reads it |
| Governance decisions | `data/audit/audit_log.jsonl` + Supabase `audit_log` | Decisions page (`/api/decisions`) |
| Drift / fairness history | `data/drift/drift_history.jsonl` | Drift page (`/api/drift`) |
| Live prediction metrics | Prometheus + Pushgateway | <http://localhost:9090> → query `prediction_requests_total`, `drift_score`, `fairness_dpd`; or Grafana <http://localhost:3002> (admin / arbiter) |

The dashboard never renders mock data: it reads MLflow's registry, the audit log and
drift history through `/api/models`, `/api/decisions` and `/api/drift`, and shows a real
empty state when a source has no records yet.

Full setup, training pipeline, Docker, and dashboard instructions: `PROJECT.md` § 6.

## Project structure

See `PROJECT.md` § 4 for the full annotated directory tree.

## Documentation

- Model card
- Data card
- Responsible AI statement

## License

MIT — see `LICENSE`.
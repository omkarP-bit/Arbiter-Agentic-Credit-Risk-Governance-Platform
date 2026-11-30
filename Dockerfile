# syntax=docker/dockerfile:1.7
# ──────────────────────────────────────────────────────────────────────────────
# Arbiter — all-in-one image
#
# Contains everything needed to run the platform:
#   * MLflow tracking server + model registry        :5000
#   * FastAPI serving layer                          :8000
#   * Next.js governance dashboard                   :3000
#
# Start it with:
#   docker compose up --build
# ──────────────────────────────────────────────────────────────────────────────

# ── Stage 1: build the dashboard ─────────────────────────────────────────────
FROM node:22-bookworm-slim AS dashboard-build

WORKDIR /build/dashboard
ENV NEXT_TELEMETRY_DISABLED=1

COPY dashboard/package.json dashboard/package-lock.json ./
RUN npm ci

COPY dashboard/ ./
RUN npm run build


# ── Stage 2: install Python dependencies ─────────────────────────────────────
FROM python:3.11-slim AS python-deps

ENV PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /build
RUN apt-get update && apt-get install -y --no-install-recommends \
        gcc \
        g++ \
        libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements-docker.txt .
RUN pip install --no-cache-dir --prefix=/install -r requirements-docker.txt


# ── Stage 3: runtime ─────────────────────────────────────────────────────────
FROM python:3.11-slim AS runtime

# Node.js runtime (needed only to serve the pre-built Next.js dashboard).
COPY --from=node:22-bookworm-slim /usr/local/bin/node /usr/local/bin/node

RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        libgomp1 \
        libstdc++6 \
    && rm -rf /var/lib/apt/lists/*

COPY --from=python-deps /install /usr/local

WORKDIR /app

COPY src ./src
COPY scripts ./scripts
COPY pyproject.toml ./
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh

# Next.js standalone server + static assets.
COPY --from=dashboard-build /build/dashboard/.next/standalone /app/dashboard
COPY --from=dashboard-build /build/dashboard/.next/static /app/dashboard/.next/static
COPY --from=dashboard-build /build/dashboard/public /app/dashboard/public

RUN chmod +x /usr/local/bin/entrypoint.sh \
    && mkdir -p /app/data /app/mlflow/artifacts

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    NEXT_TELEMETRY_DISABLED=1 \
    MLFLOW_TRACKING_URI=http://127.0.0.1:5000 \
    MLFLOW_BACKEND_STORE_URI=sqlite:////app/mlflow/mlflow.db \
    MLFLOW_DEFAULT_ARTIFACT_ROOT=/app/mlflow/artifacts \
    ARBITER_DATA_DIR=/app/data

EXPOSE 3000 5000 8000

HEALTHCHECK --interval=20s --timeout=5s --start-period=180s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]

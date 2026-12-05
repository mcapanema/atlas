# syntax=mirror.gcr.io/docker/dockerfile:1

# Docker Hub images come through mirror.gcr.io, Google's public Docker Hub
# mirror: CI's anonymous Docker Hub pulls hit its rate limit (429 Too Many
# Requests). Pinned so Dependabot's docker ecosystem can bump them (an
# unpinned tag can't be bumped — or reproduced). Node major tracks web/.nvmrc (and web-next/.nvmrc).
FROM ghcr.io/astral-sh/uv:0.13.12 AS uv

# --- Frontend build -----------------------------------------------------
FROM mirror.gcr.io/library/node:24-alpine AS frontend-build
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# --- Frontend (web-next) build ------------------------------------------
FROM mirror.gcr.io/library/node:24-alpine AS frontend-next-build
WORKDIR /app/web-next
COPY web-next/package.json web-next/package-lock.json ./
RUN npm ci
COPY web-next/ ./
RUN npm run build

# --- Backend + compiled frontends ----------------------------------------
FROM mirror.gcr.io/library/python:3.13-slim AS backend
COPY --from=uv /uv /uvx /bin/
WORKDIR /app

# Install deps first so this layer is cached across app-code-only changes.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev

COPY app/ ./app/
COPY migrations/ ./migrations/
COPY alembic.ini ./
COPY --from=frontend-build /app/web/dist ./web/dist
COPY --from=frontend-next-build /app/web-next/dist ./web-next/dist

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1

EXPOSE 8000
# exec: uvicorn replaces sh as PID 1, so `docker stop`'s SIGTERM reaches it and
# its shutdown releases data/atlas.db.lease (sh doesn't pass signals on).
# --timeout-graceful-shutdown: uvicorn runs the lifespan shutdown only after open
# requests finish (an LLM call can take longer); the bound keeps it under
# Docker's 10 s SIGKILL, so the lease is released.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --timeout-graceful-shutdown 5"]

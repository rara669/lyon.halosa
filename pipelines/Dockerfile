FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    DAGSTER_HOME=/opt/dagster/home \
    POSTGRES_PORT=5432 \
    DBT_PROJECT_DIR=/opt/dagster/app/dbt \
    DBT_PROFILES_DIR=/opt/dagster/app/dbt

WORKDIR /opt/dagster/app

# Client PostgreSQL 17 (pg_dump / pg_restore) pour les sauvegardes — même
# version majeure que le serveur, fournie directement par Debian 13.
RUN apt-get update \
    && apt-get install -y --no-install-recommends postgresql-client-17 \
    && rm -rf /var/lib/apt/lists/*

# 1) Dépendances d'abord : cette couche reste en cache tant que
#    pyproject.toml ne change pas (rebuilds beaucoup plus rapides).
COPY pyproject.toml ./
RUN mkdir lyon_pipelines && touch lyon_pipelines/__init__.py \
    && pip install --no-cache-dir . \
    && pip uninstall -y lyon-pipelines \
    && rm -rf lyon_pipelines build *.egg-info

# 2) Puis le code (installé en mode éditable : le projet dbt reste à côté).
COPY lyon_pipelines ./lyon_pipelines
COPY dbt ./dbt
RUN pip install --no-cache-dir --no-deps -e . \
    # Le manifest dbt est généré au build : Dagster le lit au démarrage.
    && cd dbt && dbt parse --quiet

COPY dagster.yaml workspace.yaml /opt/dagster/home/

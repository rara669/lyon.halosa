#!/bin/sh
# Exécuté UNE SEULE FOIS par l'image Postgres, à la création du volume.
# (Pour le rejouer : docker compose down -v — attention, efface les données.)
set -eu

psql -v ON_ERROR_STOP=1 \
     -v web_pw="$WEB_DB_PASSWORD" \
     --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'EOSQL'

-- Base séparée pour les métadonnées internes de Dagster (runs, logs, schedules).
CREATE DATABASE dagster;

-- Architecture "médaillon" :
--   raw     = bronze : réponses d'API brutes (JSONB), jamais modifiées
--   staging = silver : données typées et nettoyées (vues dbt)
--   marts   = gold   : tables prêtes pour le site et les analyses (dbt)
--   ops     = métadonnées : stats des jeux de données, santé des pipelines
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE SCHEMA IF NOT EXISTS raw;
CREATE SCHEMA IF NOT EXISTS staging;
CREATE SCHEMA IF NOT EXISTS marts;
CREATE SCHEMA IF NOT EXISTS ops;

-- Rôle du site web : lecture seule, et seulement sur ce qui est "publiable".
CREATE ROLE web_reader LOGIN PASSWORD :'web_pw';
GRANT CONNECT ON DATABASE :"DBNAME" TO web_reader;
GRANT USAGE ON SCHEMA marts, ops TO web_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA marts, ops TO web_reader;
-- Les tables créées plus tard par dbt/Dagster seront lisibles automatiquement.
ALTER DEFAULT PRIVILEGES IN SCHEMA marts GRANT SELECT ON TABLES TO web_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA ops   GRANT SELECT ON TABLES TO web_reader;

EOSQL

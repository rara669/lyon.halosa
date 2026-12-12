"""Accès PostgreSQL partagé par tous les assets.

Convention "bronze" : chaque table `raw.<nom>` a toujours la même forme
  (id, ingested_at, source_url, payload JSONB)
et contient UNE LIGNE PAR RÉPONSE D'API (un "snapshot").
On stocke la réponse telle quelle ; tout le typage/nettoyage est fait ensuite
par dbt. Avantages : on peut rejouer les transformations sans rappeler l'API,
et un changement de format côté source ne fait jamais planter l'ingestion.
"""

from __future__ import annotations

from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from typing import Any

import dagster as dg
import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb


class PostgresResource(dg.ConfigurableResource):
    host: str
    port: int = 5432
    user: str
    password: str
    dbname: str

    @contextmanager
    def connect(self) -> Iterator[psycopg.Connection]:
        with psycopg.connect(
            host=self.host,
            port=self.port,
            user=self.user,
            password=self.password,
            dbname=self.dbname,
            application_name="lyon-pipelines",
            # base injoignable : échouer vite plutôt qu'attendre le délai TCP du système
            connect_timeout=10,
        ) as conn:
            yield conn

    def ensure_raw_table(self, conn: psycopg.Connection, table: str) -> sql.Composed:
        ident = sql.Identifier("raw", table)
        conn.execute(
            sql.SQL(
                """
                CREATE TABLE IF NOT EXISTS {} (
                    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    ingested_at timestamptz NOT NULL DEFAULT now(),
                    source_url  text        NOT NULL,
                    payload     jsonb       NOT NULL
                )
                """
            ).format(ident)
        )
        conn.execute(
            sql.SQL("CREATE INDEX IF NOT EXISTS {} ON {} (ingested_at)").format(
                sql.Identifier(f"{table}_ingested_at_idx"), ident
            )
        )
        return ident

    def insert_raw(self, table: str, source_url: str, payloads: Iterable[Any]) -> int:
        """Ajoute des réponses brutes dans `raw.<table>` (créée si besoin).

        Retourne le nombre de lignes insérées.
        """
        rows = [(source_url, Jsonb(p)) for p in payloads]
        with self.connect() as conn:
            ident = self.ensure_raw_table(conn, table)
            if rows:
                with conn.cursor() as cur:
                    cur.executemany(
                        sql.SQL("INSERT INTO {} (source_url, payload) VALUES (%s, %s)").format(
                            ident
                        ),
                        rows,
                    )
        return len(rows)

    def fetch_all(self, query: str | sql.Composed, params: Any = None) -> list[tuple]:
        with self.connect() as conn:
            return conn.execute(query, params).fetchall()

    def execute(self, query: str | sql.Composed, params: Any = None) -> int:
        """Exécute une requête d'écriture et retourne le nombre de lignes touchées."""
        with self.connect() as conn:
            return conn.execute(query, params).rowcount

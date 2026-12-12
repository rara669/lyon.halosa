"""Documentation dbt publiée sur le site (/dbt-docs).

`dbt docs generate --static` produit UN fichier HTML autonome (lignage,
descriptions, colonnes, tests, SQL compilé). On le range dans ops.dbt_docs :
le site le sert depuis la base, sans volume partagé entre conteneurs — ça
marche pareil en local et sur le VPS.

La génération écrit dans un dossier temporaire : le manifest lu par Dagster
(dbt/target) n'est jamais modifié pendant qu'il tourne.
"""

import subprocess
import tempfile
from pathlib import Path

import dagster as dg

from lyon_pipelines.assets.dbt import lyon_dbt_models, lyon_dbt_project
from lyon_pipelines.resources import PostgresResource


@dg.asset(
    key=["ops", "dbt_docs"],
    group_name="ops",
    kinds={"dbt", "postgres"},
    deps=[lyon_dbt_models],
    description="Documentation dbt statique (lignage, colonnes, tests), servie sur /dbt-docs.",
)
def dbt_docs(context: dg.AssetExecutionContext, postgres: PostgresResource) -> dg.MaterializeResult:
    with tempfile.TemporaryDirectory() as target:
        result = subprocess.run(
            ["dbt", "docs", "generate", "--static", "--target-path", target, "--quiet"],
            cwd=lyon_dbt_project.project_dir,
            capture_output=True,
            text=True,
            timeout=15 * 60,  # ne jamais occuper indéfiniment un des 2 créneaux de run
        )
        if result.returncode != 0:
            raise RuntimeError(f"dbt docs generate a échoué : {result.stdout[-2000:]}")
        html = (Path(target) / "static_index.html").read_text()

    with postgres.connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS ops.dbt_docs (
                id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),  -- une seule ligne
                generated_at timestamptz NOT NULL DEFAULT now(),
                html text NOT NULL
            )
            """
        )
        conn.execute(
            """
            INSERT INTO ops.dbt_docs (id, html) VALUES (1, %s)
            ON CONFLICT (id) DO UPDATE SET html = excluded.html, generated_at = now()
            """,
            (html,),
        )
    context.log.info(f"Documentation dbt publiée ({len(html) / 1e6:.1f} Mo)")
    return dg.MaterializeResult(metadata={"size_mb": round(len(html) / 1e6, 2)})

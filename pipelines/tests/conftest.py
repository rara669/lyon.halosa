"""Génère le manifest dbt avant les tests (Dagster le lit à l'import des définitions)."""

import subprocess

from lyon_pipelines.config import DBT_PROJECT_DIR


def pytest_configure(config):
    if not (DBT_PROJECT_DIR / "target" / "manifest.json").exists():
        subprocess.run(
            ["dbt", "parse", "--quiet", "--profiles-dir", str(DBT_PROJECT_DIR)],
            cwd=DBT_PROJECT_DIR,
            check=True,
        )

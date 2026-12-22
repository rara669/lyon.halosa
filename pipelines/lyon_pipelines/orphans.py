"""Libère les runs coupés par un redémarrage du conteneur `dagster-code`.

Les runs sont des sous-processus de ce conteneur : quand il démarre, aucun run ne peut
être réellement en cours. Ceux que la base déclare encore actifs ont été tués (déploiement,
crash, OOM), et chacun occupe pour toujours une des deux places de la file : deux runs
fantômes suffisent à arrêter toute la collecte. Exécuté avant le serveur de code
(infra/docker-compose.yml).
"""

import dagster as dg

ACTIVE = [
    dg.DagsterRunStatus.STARTING,
    dg.DagsterRunStatus.STARTED,
    dg.DagsterRunStatus.CANCELING,
]


def cancel_orphan_runs(instance: dg.DagsterInstance) -> list[str]:
    """Marque comme annulés les runs restés actifs ; retourne leurs identifiants."""
    runs = instance.get_runs(filters=dg.RunsFilter(statuses=ACTIVE))
    for run in runs:
        instance.report_run_canceled(run, message="Run interrompu par un redémarrage du conteneur.")
    return [run.run_id for run in runs]


if __name__ == "__main__":
    with dg.DagsterInstance.get() as dagster_instance:
        print(f"Runs interrompus libérés : {len(cancel_orphan_runs(dagster_instance))}", flush=True)

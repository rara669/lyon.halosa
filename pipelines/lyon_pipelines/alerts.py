"""Alertes : prévenir quand quelque chose casse, sans devoir surveiller l'UI.

Deux déclencheurs :
  - run_failure_alert / run_recovery_alert : un job passe en échec (API en panne,
    bug, dbt en erreur…) puis refonctionne — une alerte par changement d'état ;
  - check_failure_alert : un asset check échoue (source plus fraîche, test dbt,
    sauvegarde non restaurable…). Il ne réalerte pas tant que le check reste en
    échec, et envoie un message quand il repasse au vert.

Canaux (optionnels, variables d'environnement) : ntfy (notification push sur
téléphone, gratuit) et/ou webhook Discord. Sans configuration, l'alerte est
seulement écrite dans les logs du sensor.
"""

import json
from dataclasses import dataclass

import dagster as dg
import httpx

from lyon_pipelines.config import alert_targets, dagster_public_url

# Au plus N événements de check lus par tick (le sensor rattrape au tick suivant).
CHECK_EVENTS_PER_TICK = 500


@dataclass(frozen=True)
class Alert:
    title: str
    message: str
    severity: str = "error"  # error | warning | resolved
    link: str | None = None


def send_alert(alert: Alert, log=None) -> list[str]:
    """Envoie l'alerte sur chaque canal configuré ; retourne les canaux qui ont réussi.

    Une alerte qui n'arrive pas ne doit jamais faire échouer le sensor :
    les erreurs réseau sont seulement journalisées.
    """
    sent = []
    for channel, url in alert_targets().items():
        try:
            if channel == "ntfy":
                _send_ntfy(url, alert)
            elif channel == "discord":
                _send_discord(url, alert)
            sent.append(channel)
        except httpx.HTTPError as exc:
            if log:
                log.warning(f"Alerte non envoyée sur {channel} : {exc}")
    if log:
        log.info(f"[alerte {alert.severity}] {alert.title} — {alert.message} → {sent or 'logs'}")
    return sent


def _send_ntfy(url: str, alert: Alert) -> None:
    headers = {
        "Title": alert.title.encode("utf-8"),
        "Priority": {"error": "high", "warning": "default", "resolved": "low"}[alert.severity],
        "Tags": {"error": "rotating_light", "warning": "warning", "resolved": "white_check_mark"}[
            alert.severity
        ],
    }
    if alert.link:
        headers["Click"] = alert.link
    httpx.post(
        url, content=alert.message.encode("utf-8"), headers=headers, timeout=10
    ).raise_for_status()


def _send_discord(url: str, alert: Alert) -> None:
    color = {"error": 0xD64545, "warning": 0xE0A100, "resolved": 0x2E9E5B}[alert.severity]
    embed = {"title": alert.title, "description": alert.message, "color": color}
    if alert.link:
        embed["url"] = alert.link
    httpx.post(url, json={"embeds": [embed]}, timeout=10).raise_for_status()


def _run_link(run_id: str) -> str | None:
    base = dagster_public_url()
    return f"{base}/runs/{run_id}" if base else None


# ── Runs en échec ────────────────────────────────────────────────────────────
FINISHED = [dg.DagsterRunStatus.SUCCESS, dg.DagsterRunStatus.FAILURE]


def previous_status(instance: dg.DagsterInstance, run: dg.DagsterRun) -> str | None:
    """Statut du run terminé précédent du même job (None s'il n'y en a pas).

    Sert à ne signaler que les changements : un job qui échoue toutes les
    2 minutes ne doit envoyer qu'UNE alerte, pas 30 par heure.
    """
    records = instance.get_run_records(
        filters=dg.RunsFilter(job_name=run.job_name, statuses=FINISHED), limit=10
    )
    ids = [r.dagster_run.run_id for r in records]  # du plus récent au plus ancien
    if run.run_id in ids:
        older = records[ids.index(run.run_id) + 1 :]
    else:
        older = records
    return older[0].dagster_run.status.value if older else None


@dg.run_failure_sensor(
    name="run_failure_alert",
    monitor_all_code_locations=True,
    default_status=dg.DefaultSensorStatus.RUNNING,
    minimum_interval_seconds=60,
    description=(
        "Alerte (ntfy / Discord) quand un job passe en échec — une seule fois tant "
        "qu'il reste en échec."
    ),
)
def run_failure_alert(context: dg.RunFailureSensorContext):
    run = context.dagster_run
    if previous_status(context.instance, run) == "FAILURE":
        context.log.info(f"{run.job_name} toujours en échec : déjà signalé.")
        return
    error = context.failure_event.message or "erreur inconnue"
    send_alert(
        Alert(
            title=f"Job en échec : {run.job_name}",
            message=error[:500],
            link=_run_link(run.run_id),
        ),
        log=context.log,
    )


@dg.run_status_sensor(
    name="run_recovery_alert",
    run_status=dg.DagsterRunStatus.SUCCESS,
    monitor_all_code_locations=True,
    default_status=dg.DefaultSensorStatus.RUNNING,
    minimum_interval_seconds=60,
    description="Prévient quand un job en échec refonctionne.",
)
def run_recovery_alert(context: dg.RunStatusSensorContext):
    run = context.dagster_run
    if previous_status(context.instance, run) == "FAILURE":
        send_alert(
            Alert(f"Job rétabli : {run.job_name}", "Le dernier run a réussi.", "resolved"),
            log=context.log,
        )


# ── Asset checks en échec ────────────────────────────────────────────────────
def check_transitions(
    evaluations: list[tuple[str, bool, str]], state: dict[str, bool]
) -> tuple[list[tuple[str, bool, str]], dict[str, bool]]:
    """Ne garde que les changements d'état (vert → rouge, rouge → vert).

    `evaluations` : (clé du check, réussi ?, sévérité) dans l'ordre chronologique.
    `state` : dernier état connu de chaque check (persisté dans le curseur du sensor).
    Un check en échec n'est signalé qu'une fois, pas à chaque évaluation.
    """
    state = dict(state)
    changes = []
    for key, passed, severity in evaluations:
        previous = state.get(key, True)  # inconnu = considéré vert
        state[key] = passed
        if passed != previous:
            changes.append((key, passed, severity))
    return changes, state


@dg.sensor(
    name="check_failure_alert",
    default_status=dg.DefaultSensorStatus.RUNNING,
    minimum_interval_seconds=60,
    description=(
        "Alerte quand un asset check passe en échec (fraîcheur, qualité, test dbt, "
        "sauvegarde) puis quand il redevient vert."
    ),
)
def check_failure_alert(context: dg.SensorEvaluationContext):
    cursor = json.loads(context.cursor) if context.cursor else {"after": None, "state": {}}
    records = context.instance.get_event_records(
        dg.EventRecordsFilter(
            event_type=dg.DagsterEventType.ASSET_CHECK_EVALUATION,
            after_cursor=cursor["after"],
        ),
        limit=CHECK_EVENTS_PER_TICK,
        ascending=True,
    )
    if cursor["after"] is None:
        # Premier démarrage : on se place à la fin de l'historique sans tout réalerter.
        latest = context.instance.get_event_records(
            dg.EventRecordsFilter(event_type=dg.DagsterEventType.ASSET_CHECK_EVALUATION),
            limit=1,
            ascending=False,
        )
        cursor["after"] = latest[0].storage_id if latest else 0
        context.update_cursor(json.dumps(cursor))
        return dg.SkipReason("Initialisation du curseur.")
    if not records:
        return dg.SkipReason("Aucun nouveau résultat de check.")

    evaluations, run_of = [], {}
    for record in records:
        ev = record.event_log_entry.dagster_event.event_specific_data
        key = f"{ev.asset_key.to_user_string()}:{ev.check_name}"
        evaluations.append((key, ev.passed, ev.severity.value))
        run_of[key] = record.event_log_entry.run_id
    changes, state = check_transitions(evaluations, cursor["state"])

    for key, passed, severity in changes:
        asset, check = key.split(":", 1)
        if passed:
            alert = Alert(f"Check revenu au vert : {check}", f"Asset {asset}", "resolved")
        else:
            level = "error" if severity == "ERROR" else "warning"
            alert = Alert(f"Check en échec : {check}", f"Asset {asset}", level)
        send_alert(
            Alert(alert.title, alert.message, alert.severity, _run_link(run_of[key])),
            log=context.log,
        )

    cursor = {"after": records[-1].storage_id, "state": state}
    context.update_cursor(json.dumps(cursor))
    return dg.SkipReason(f"{len(records)} résultats lus, {len(changes)} changement(s) d'état.")


sensors = [run_failure_alert, run_recovery_alert, check_failure_alert]

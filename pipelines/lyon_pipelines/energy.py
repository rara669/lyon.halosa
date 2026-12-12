"""Lecture des sources « énergie à Lyon » : fonctions pures, sans réseau ni base,
testées sur des fixtures synthétiques (tests/energy_fixture.py).

- éCO2mix (RTE via ODRÉ) : JSON, une ligne par quart d'heure. Le jeu temps réel
  pré-remplit la journée entière avec des valeurs nulles : seules les lignes dont la
  consommation est renseignée sont des mesures.
- Prix des carburants (flux instantané) : JSON, une ligne par station, des colonnes
  `<carburant>_prix` / `<carburant>_maj`. Attention : `_maj` est l'heure LOCALE de
  mise à jour, publiée avec un suffixe « +00:00 » trompeur (vérifié : des prix
  « mis à jour » 30 min dans le futur en UTC). dbt la relit comme heure de Paris.
- Brent (FRED, série EIA DCOILBRENTEU) : CSV « date,valeur », « . » = pas de cotation.
- BCE : CSV SDMX (`format=csvdata`), une observation par jour ouvré.

Comme pour le reste de la couche bronze, on ne type rien ici au-delà du strict
nécessaire pour passer en JSON : dbt fait le reste (staging).
"""

from __future__ import annotations

import csv
import io
from collections.abc import Iterable
from datetime import date, datetime, timedelta
from typing import Any

MISSING_MARKERS = {"", ".", "…", "...", "..", "-", "–", "n/a", "na", "nan"}

# éCO2mix régional : filières de production (MW) et filières bas carbone.
ECO2MIX_PRODUCTION_FIELDS = (
    "nucleaire",
    "hydraulique",
    "solaire",
    "eolien",
    "thermique",
    "bioenergies",
)
ECO2MIX_LOW_CARBON_FIELDS = ("nucleaire", "hydraulique", "solaire", "eolien", "bioenergies")
# Premier chargement : une semaine d'historique ; ensuite on relit les 3 dernières
# heures à chaque passage (RTE complète et corrige les quarts d'heure récents).
ECO2MIX_FIRST_LOAD = timedelta(days=7)
ECO2MIX_REVISION_LOOKBACK = timedelta(hours=3)

# Carburants du flux instantané (préfixe des colonnes → libellé affiché).
FUELS = {
    "gazole": "Gazole",
    "e10": "SP95-E10",
    "sp95": "SP95",
    "sp98": "SP98",
    "e85": "E85",
    "gplc": "GPLc",
}
FUEL_FIELDS = (
    "id",
    "cp",
    "ville",
    "adresse",
    "geom",
    "carburants_rupture_temporaire",
    *(f"{fuel}_{suffix}" for fuel in FUELS for suffix in ("prix", "maj")),
)

# FRED : premier chargement depuis 2000, ensuite 30 jours de recouvrement (l'EIA
# publie avec quelques jours de retard et corrige parfois la dernière semaine).
BRENT_FIRST_DATE = date(2000, 1, 1)
BRENT_OVERLAP = timedelta(days=30)
# BCE : la série commence le 4 janvier 1999 ; ensuite, recouvrement de 10 jours.
ECB_FIRST_DATE = date(1999, 1, 4)
ECB_OVERLAP = timedelta(days=10)


def to_number(value: Any) -> float | None:
    """Nombre ou None : tolère les chaînes (« -1 », « 1,95 »), les marqueurs de valeur
    manquante (« . », « … ») ; un booléen n'est jamais un nombre."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        return float(value) if value == value else None  # NaN → None
    text = str(value).strip().replace(" ", "").replace(" ", "")
    if text.lower() in MISSING_MARKERS:
        return None
    try:
        return float(text.replace(",", "."))
    except ValueError:
        return None


def parse_timestamp(value: Any) -> datetime | None:
    """Horodatage ISO 8601 avec fuseau (« 2026-12-12T11:00:00+00:00 » ou « …Z »)."""
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else None


def _quote(value: str) -> str:
    return '"' + value.replace('"', "") + '"'


# ── éCO2mix ──────────────────────────────────────────────────────────────────
def eco2mix_where(since: datetime, region: str | None = None) -> str:
    """Clause ODSQL : depuis `since` (UTC), uniquement les quarts d'heure mesurés, et la
    région si elle est donnée (le jeu national n'a pas de colonne région)."""
    clauses = [
        f"date_heure >= date'{since.strftime('%Y-%m-%dT%H:%M:%SZ')}'",
        "consommation is not null",
    ]
    if region:
        clauses.insert(0, f"libelle_region = {_quote(region)}")
    return " and ".join(clauses)


def complete_records(records: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Quarts d'heure réellement mesurés (consommation et horodatage renseignés)."""
    return [
        r
        for r in records
        if isinstance(r, dict)
        and to_number(r.get("consommation")) is not None
        and parse_timestamp(r.get("date_heure")) is not None
    ]


def last_measured_at(snapshots: Iterable[Iterable[dict[str, Any]] | None]) -> datetime | None:
    """Dernier quart d'heure mesuré parmi plusieurs réponses brutes (listes de lignes)."""
    stamps = [
        parse_timestamp(r.get("date_heure"))
        for records in snapshots
        for r in complete_records(records or [])
    ]
    return max((s for s in stamps if s), default=None)


def eco2mix_window_start(last_measured: datetime | None, now: datetime) -> datetime:
    """Début de la fenêtre à demander : une semaine au premier passage, sinon le dernier
    relevé moins 3 h (corrections de RTE), sans jamais remonter plus d'une semaine."""
    floor = now - ECO2MIX_FIRST_LOAD
    if last_measured is None:
        return floor
    return max(last_measured - ECO2MIX_REVISION_LOOKBACK, floor)


def latest_reading(records: Iterable[dict[str, Any]]) -> dict[str, Any] | None:
    """Résumé du dernier quart d'heure régional mesuré (métadonnées Dagster)."""
    complete = complete_records(records)
    if not complete:
        return None
    last = max(complete, key=lambda r: parse_timestamp(r["date_heure"]))
    production = {f: to_number(last.get(f)) for f in ECO2MIX_PRODUCTION_FIELDS}
    total = sum(v for v in production.values() if v is not None)
    low_carbon = sum(production[f] or 0 for f in ECO2MIX_LOW_CARBON_FIELDS)
    return {
        "measured_at": last["date_heure"],
        "consumption_mw": to_number(last.get("consommation")),
        "production_mw": total,
        "exchanges_mw": to_number(last.get("ech_physiques")),
        "low_carbon_share": round(low_carbon / total, 4) if total > 0 else None,
    }


# ── Prix des carburants ──────────────────────────────────────────────────────
def fuel_where(postal_codes: Iterable[str]) -> str:
    """Clause ODSQL : stations dont le code postal est dans la liste."""
    codes = [c.strip() for c in postal_codes if c and c.strip()]
    if not codes:
        raise ValueError("Aucun code postal configuré pour les stations-service")
    return f"cp in ({', '.join(_quote(c) for c in codes)})"


def fuel_summary(stations: Iterable[dict[str, Any]]) -> dict[str, Any]:
    """Nombre de stations et prix médian par carburant (métadonnées Dagster ; le vrai
    calcul, avec le filtre des prix périmés, est fait par dbt)."""
    stations = [s for s in stations if isinstance(s, dict)]
    summary: dict[str, Any] = {"stations": len(stations)}
    for fuel in FUELS:
        prices = sorted(p for s in stations if (p := to_number(s.get(f"{fuel}_prix"))) is not None)
        summary[f"{fuel}_stations"] = len(prices)
        if prices:
            mid = len(prices) // 2
            median = prices[mid] if len(prices) % 2 else (prices[mid - 1] + prices[mid]) / 2
            summary[f"{fuel}_median_eur_l"] = round(median, 3)
    return summary


# ── Brent (FRED) ─────────────────────────────────────────────────────────────
def parse_fred_csv(text: str, series: str) -> list[dict[str, Any]]:
    """CSV FRED → [{date, value}] trié par date, jours sans cotation écartés.

    L'en-tête de la colonne date a changé avec le temps (« DATE », puis
    « observation_date ») : on prend la première colonne, et la colonne de la série
    (ou la deuxième à défaut)."""
    reader = csv.reader(io.StringIO(text.lstrip("﻿")))
    header = [h.strip() for h in next(reader, [])]
    if len(header) < 2:
        return []
    value_idx = header.index(series) if series in header else 1
    observations: dict[str, float] = {}
    for row in reader:
        if len(row) <= value_idx:
            continue
        try:
            day = date.fromisoformat(row[0].strip())
        except ValueError:
            continue
        value = to_number(row[value_idx])
        if value is not None:
            observations[day.isoformat()] = value
    return [{"date": d, "value": observations[d]} for d in sorted(observations)]


def brent_start_date(last_date: date | None) -> date:
    """Première date à demander à FRED : depuis 2000 au premier passage, sinon un
    recouvrement de 30 jours avec la dernière cotation chargée."""
    if last_date is None:
        return BRENT_FIRST_DATE
    return max(last_date - BRENT_OVERLAP, BRENT_FIRST_DATE)


# ── BCE ──────────────────────────────────────────────────────────────────────
def parse_ecb_csv(text: str) -> list[dict[str, Any]]:
    """CSV SDMX de la BCE → [{date, value, currency, currency_denom}] trié par date.

    Les lignes sans valeur (jour sans fixing) ou mal formées sont écartées."""
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    observations: dict[str, dict[str, Any]] = {}
    for row in reader:
        value = to_number(row.get("OBS_VALUE"))
        try:
            day = date.fromisoformat((row.get("TIME_PERIOD") or "").strip())
        except ValueError:
            continue
        if value is None:
            continue
        observations[day.isoformat()] = {
            "date": day.isoformat(),
            "value": value,
            "currency": (row.get("CURRENCY") or "").strip() or None,
            "currency_denom": (row.get("CURRENCY_DENOM") or "").strip() or None,
        }
    return [observations[k] for k in sorted(observations)]


def ecb_start_period(last_date: date | None) -> date:
    """Première date à demander : toute la série au premier passage, sinon un
    recouvrement de 10 jours avec le dernier fixing chargé."""
    if last_date is None:
        return ECB_FIRST_DATE
    return max(last_date - ECB_OVERLAP, ECB_FIRST_DATE)

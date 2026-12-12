"""Constantes et configuration lue dans l'environnement."""

from __future__ import annotations

import os
from pathlib import Path

# Centre de Lyon (place Bellecour) — utilisé pour la météo.
LYON_LAT = 45.7578
LYON_LON = 4.8320
TIMEZONE = "Europe/Paris"

# Emprise approximative de la Métropole de Lyon (sud, ouest, nord, est).
METROPOLE_BBOX = (45.60, 4.70, 45.90, 5.05)

GRANDLYON_GEOSERVER = "https://data.grandlyon.com/geoserver"
GRANDLYON_RDATA = "https://data.grandlyon.com/fr/datapusher/ws/rdata"

DBT_PROJECT_DIR = Path(os.getenv("DBT_PROJECT_DIR", Path(__file__).resolve().parent.parent / "dbt"))


def env(name: str, default: str = "") -> str:
    """Variable d'environnement ; une valeur vide (ex. `TCL_WATCHED_STOPS=` dans .env)
    compte comme absente, pour ne pas écraser la valeur par défaut."""
    return os.getenv(name, "").strip() or default


def grandlyon_auth() -> tuple[str, str] | None:
    """Identifiants data.grandlyon.com (TCL temps réel), ou None s'ils manquent."""
    user, password = env("GRANDLYON_USER"), env("GRANDLYON_PASSWORD")
    return (user, password) if user and password else None


def openagenda_key() -> str | None:
    return env("OPENAGENDA_KEY") or None


def openagenda_agenda_uids() -> list[str]:
    return [uid.strip() for uid in env("OPENAGENDA_AGENDA_UIDS").split(",") if uid.strip()]


def alert_targets() -> dict[str, str]:
    """Canaux d'alerte configurés : {"ntfy": url, "discord": url} (vide = logs seulement)."""
    targets = {"ntfy": env("ALERT_NTFY_URL"), "discord": env("ALERT_DISCORD_WEBHOOK_URL")}
    return {name: url for name, url in targets.items() if url}


def dagster_public_url() -> str:
    """URL de l'UI Dagster, pour mettre un lien cliquable dans les alertes."""
    domain = env("DOMAIN")
    return env("DAGSTER_PUBLIC_URL", f"https://dagster.{domain}" if domain else "")


# ── Énergie à Lyon ───────────────────────────────────────────────────────────
# RTE éCO2mix temps réel (régional + national), diffusé par l'ODRÉ (licence Etalab).
ODRE_DATASETS_API = "https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets"
ECO2MIX_REGIONAL_DATASET = "eco2mix-regional-tr"
ECO2MIX_NATIONAL_DATASET = "eco2mix-national-tr"
# Prix des carburants, flux instantané officiel (data.economie.gouv.fr, licence Etalab).
FUEL_PRICES_API = (
    "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/"
    "prix-des-carburants-en-france-flux-instantane-v2"
)
# Brent daté (série EIA republiée par la Fed de Saint-Louis), CSV public sans clé.
FRED_GRAPH_CSV = "https://fred.stlouisfed.org/graph/fredgraph.csv"
FRED_BRENT_SERIES = "DCOILBRENTEU"
# BCE, taux de référence quotidien (USD pour 1 EUR), API SDMX du Data Portal.
ECB_DATA_API = "https://data-api.ecb.europa.eu/service/data"
ECB_FX_SERIES = "EXR/D.USD.EUR.SP00.A"

# Codes postaux de la Métropole de Lyon retenus pour les stations-service : Lyon
# (69001–69009) et les communes de la Métropole dont le code postal ne déborde pas
# (ou presque) sur des communes hors Métropole. Un code postal n'est pas une limite
# administrative : 69250, 69270, 69290, 69380 et 69390 sont écartés car partagés
# avec des communes extérieures.
METROPOLE_POSTAL_CODES = (
    "69001,69002,69003,69004,69005,69006,69007,69008,69009,"
    "69100,69110,69120,69130,69140,69150,69160,69190,69200,69230,69260,69300,69310,"
    "69320,69330,69340,69350,69370,69410,69500,69520,69540,69570,69580,69600,69680,"
    "69700,69760,69780,69800,69960"
)


def eco2mix_region() -> str:
    """Région éCO2mix suivie : celle de Lyon (Bugey, Saint-Alban, barrages du Rhône)."""
    return env("ECO2MIX_REGION", "Auvergne-Rhône-Alpes")


def fuel_postal_codes() -> list[str]:
    """Codes postaux des stations suivies (surcharge possible : FUEL_POSTAL_CODES)."""
    raw = env("FUEL_POSTAL_CODES", METROPOLE_POSTAL_CODES)
    return [code.strip() for code in raw.split(",") if code.strip()]


BACKUP_DIR = Path(env("BACKUP_DIR", "/backups"))
# Rotation : 7 sauvegardes quotidiennes + 4 hebdomadaires (celles du dimanche).
BACKUP_KEEP_DAILY = int(env("BACKUP_KEEP_DAILY", "7"))
BACKUP_KEEP_WEEKLY = int(env("BACKUP_KEEP_WEEKLY", "4"))


def backup_s3() -> dict[str, str] | None:
    """Stockage objet S3-compatible (Backblaze B2, Scaleway, R2…) pour la copie hors site."""
    conf = {
        "endpoint_url": env("BACKUP_S3_ENDPOINT"),
        "bucket": env("BACKUP_S3_BUCKET"),
        "access_key": env("BACKUP_S3_ACCESS_KEY"),
        "secret_key": env("BACKUP_S3_SECRET_KEY"),
        "region": env("BACKUP_S3_REGION", "auto"),
        "prefix": env("BACKUP_S3_PREFIX", "lyon/"),
    }
    required = ("endpoint_url", "bucket", "access_key", "secret_key")
    return conf if all(conf[k] for k in required) else None


def tcl_watched_stop_names() -> list[str]:
    """Arrêts dont on historise les prochains passages (le réseau entier serait trop lourd)."""
    raw = env(
        "TCL_WATCHED_STOPS",
        # Grands pôles d'échange métro/tram (noms exacts du référentiel tclarret).
        "Bellecour,Perrache,Saxe - Gambetta,Croix-Rousse,Hôtel de Ville L. Pradel,"
        "Gare Part-Dieu V.Merle,Gare Part-Dieu Villette,Charpennes Charles Hernu,Jean Macé,"
        "Grange Blanche,Guillotière Gabriel Péri,Vieux Lyon Cat. St-Jean,Debourg,"
        "Gare de Vaise-G.Collomb,Vaulx-en-Velin La Soie,Laurent Bonnevay,Cordeliers",
    )
    return [name.strip() for name in raw.split(",") if name.strip()]


def wfs_params(typename: str, property_names: list[str] | None = None) -> dict[str, str]:
    """Paramètres d'une requête WFS GeoServer renvoyant du GeoJSON en WGS84."""
    params = {
        "SERVICE": "WFS",
        "VERSION": "2.0.0",
        "request": "GetFeature",
        "typename": typename,
        "outputFormat": "application/json",
        "SRSNAME": "EPSG:4326",
    }
    if property_names:
        params["propertyName"] = ",".join(property_names)
    return params

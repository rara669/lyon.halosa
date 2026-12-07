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

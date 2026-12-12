"""Petites réponses fictives des sources « énergie à Lyon », calquées sur les vraies
(champs, types, pièges) pour tester les parseurs sans réseau.

- éCO2mix régional : trois quarts d'heure mesurés, puis un quart d'heure futur
  pré-rempli de valeurs nulles (comme le jeu temps réel) ; « pompage » arrive en
  texte (« -1 »), comme dans la vraie réponse. Le bilan est exact :
  consommation = production + échanges + pompage + stockage.
- Carburants : trois stations, dont une sans SP98 et une avec un prix en texte.
- FRED : en-tête récent (« observation_date »), un jour férié coté « . ».
- BCE : CSV SDMX réduit à quelques colonnes, avec un jour sans valeur et un BOM.
"""


def eco2mix_regional_records() -> list[dict]:
    base = {
        "code_insee_region": "84",
        "libelle_region": "Auvergne-Rhône-Alpes",
        "nature": "Données temps réel",
    }
    rows = [
        # heure UTC, conso, thermique, nucléaire, éolien, solaire, hydraulique, pompage, bio, éch.
        ("2026-12-12T10:30:00+00:00", 8600, 290, 10620, 125, 990, 2500, "0", 80, -6005),
        ("2026-12-12T10:45:00+00:00", 8587, 296, 10626, 131, 1086, 2391, "0", 80, -6023),
        ("2026-12-12T11:00:00+00:00", 8567, 300, 10625, 136, 1185, 2238, "-1", 80, -5996),
    ]
    records = [
        base
        | {
            "date_heure": ts,
            "consommation": conso,
            "thermique": thermal,
            "nucleaire": nuclear,
            "eolien": wind,
            "solaire": solar,
            "hydraulique": hydro,
            "pompage": pumping,
            "bioenergies": bio,
            "ech_physiques": exchanges,
            "stockage_batterie": "0",
            "destockage_batterie": "0",
        }
        for ts, conso, thermal, nuclear, wind, solar, hydro, pumping, bio, exchanges in rows
    ]
    future = base | {"date_heure": "2026-12-12T22:45:00+00:00", "consommation": None}
    future |= {f: None for f in ("thermique", "nucleaire", "eolien", "solaire", "hydraulique")}
    return [*records, future]


def fuel_stations() -> list[dict]:
    return [
        {
            "id": 69003012,
            "cp": "69003",
            "ville": "Lyon",
            "adresse": "65 COURS ALBERT THOMAS",
            "geom": {"lon": 4.867, "lat": 45.747},
            "gazole_prix": 2.049,
            "gazole_maj": "2026-12-11T22:46:16+00:00",
            "e10_prix": 1.969,
            "e10_maj": "2026-12-08T22:25:53+00:00",
            "sp98_prix": None,
            "sp98_maj": None,
        },
        {
            "id": 69100001,
            "cp": "69100",
            "ville": "Villeurbanne",
            "adresse": "145, Rue Anatole France",
            "geom": {"lon": 4.88447, "lat": 45.76946},
            "gazole_prix": 1.949,
            "gazole_maj": "2026-12-11T00:43:00+00:00",
            "e10_prix": 1.911,
            "e10_maj": "2026-12-11T00:43:00+00:00",
            "sp98_prix": 2.013,
            "sp98_maj": "2026-12-11T00:43:00+00:00",
            "e85_prix": 0.858,
            "e85_maj": "2026-12-11T00:43:00+00:00",
        },
        {
            "id": 69200007,
            "cp": "69200",
            "ville": "Vénissieux",
            "adresse": "Boulevard Ambroise Croizat",
            "geom": {"lon": 4.88, "lat": 45.70},
            "gazole_prix": "1,989",
            "gazole_maj": "2026-12-12T07:10:00+00:00",
            "e10_prix": 1.929,
            "e10_maj": "2026-12-12T07:10:00+00:00",
            "sp98_prix": 2.039,
            "sp98_maj": "2026-12-12T07:10:00+00:00",
        },
    ]


FRED_BRENT_CSV = """observation_date,DCOILBRENTEU
2026-12-03,97.10
2026-12-04,96.89
2026-12-07,.
2026-12-08,101.36
not-a-date,12
"""

ECB_FX_CSV = (
    "﻿KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE,OBS_STATUS\n"
    "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-12-11,1.082,A\n"
    "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-12-09,1.088,A\n"
    "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-12-10,,M\n"
    "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-12-10,1.0855,A\n"
)

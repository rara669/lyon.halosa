# Energy module ("Énergie à Lyon")

Page: <https://dashboard-lyon.halosta.fr/energie> · API: `/api/energy/power`, `/api/energy/fuel`
(documented in `/api/openapi.json`).

Two questions, both anchored in Lyon:

1. **Where does the region's electricity come from right now, and how carbon-intensive is it?**
   RTE éCO2mix for Auvergne-Rhône-Alpes, quarter-hour by quarter-hour.
2. **What does a fill-up cost in the Métropole, and how much of it is crude oil?**
   Official pump prices compared with Brent converted to €/L, plus weekly pass-through
   from crude to pump.

## Sources

| Source | Endpoint | Cadence (job) | Bronze table | Licence |
|---|---|---|---|---|
| RTE éCO2mix regional, real time | ODRE Opendatasoft `eco2mix-regional-tr`, `exports/json` | every 15 min (`power_mix_live`) | `raw.eco2mix_regional` | Licence Ouverte v2.0 |
| RTE éCO2mix national, real time (official CO2 rate) | ODRE `eco2mix-national-tr` | every 15 min (`power_mix_live`) | `raw.eco2mix_national` | Licence Ouverte v2.0 |
| Pump prices, flux instantané v2 | data.economie.gouv.fr `prix-des-carburants-en-france-flux-instantane-v2` | every 30 min (`fuel_prices_live`) | `raw.fuel_prices_lyon` | Licence Ouverte v2.0 |
| Brent spot, USD/bbl (EIA via FRED) | `fredgraph.csv?id=DCOILBRENTEU` | 17:00, retries 20:00 and 08:00 (`energy_markets_daily`) | `raw.brent_prices` | EIA data, public domain; FRED terms of use |
| ECB reference rate USD per EUR | ECB Data Portal SDMX `EXR/D.USD.EUR.SP00.A`, CSV | 17:00, retries 20:00 and 08:00 (`energy_markets_daily`) | `raw.ecb_fx_rates` | ECB reuse policy (source must be cited) |

Every bronze table follows the platform convention: one row per API response,
`ingested_at`, `source_url`, `payload jsonb`. Raw retention (`assets/ops.py`): 14 days for
éCO2mix, 7 days for pump prices. Brent and FX are kept forever because they are small and
are the only copy of the history.

Configuration (`pipelines/lyon_pipelines/config.py`):

- `ECO2MIX_REGION` env var (default `Auvergne-Rhône-Alpes`).
- `FUEL_POSTAL_CODES` env var, a comma-separated override of `METROPOLE_POSTAL_CODES`.

Parsers are pure functions in `lyon_pipelines/energy.py`, unit-tested with fixtures in
`pipelines/tests/test_energy.py`.

## dbt models

Staging (`models/staging/energie/`):

- `stg_eco2mix__regional`, `stg_eco2mix__national`: one row per quarter-hour per snapshot,
  with null future slots dropped.
- `int_eco2mix__national_factor`: national combustion emission factor (see below).
- `stg_fuel__station_prices`: one row per station × fuel × snapshot.
- `stg_fred__brent_daily`, `stg_ecb__fx_daily`.

Facts (incremental, `full_refresh: false`):

- `fct_power_mix_regional`: quarter-hour mix, shares, balance gap, national and estimated
  regional CO2.
- `fct_fuel_price_observations`: one row per station × fuel × station update time
  (`observation_key`, unique). Keeps `first_seen_at`/`last_seen_at` across snapshots.
- `fct_fuel_prices_daily`: per day × fuel, the median/min/max of the price in effect at the
  end of the day (or now, for the current day) and the number of stations; `is_provisional`
  for today.
- `fct_brent_daily`: USD/bbl, the ECB rate used (nearest earlier fixing, ≤ 7 days),
  and €/L (`÷ usd_per_eur ÷ 158.987`).
- `fct_fx_rates_daily`.

Live views (contract enforced): `live_power_mix` and `live_fuel_prices` (with `price_rank`,
`price_age_hours`, `is_stale`).

Analyses:

- `mart_power_mix_daily` (complete days have ≥ 92 quarter-hours).
- `mart_power_low_carbon_by_hour` (last 30 days).
- `mart_fuel_vs_brent_daily`: Lyon median vs Brent €/L, spread, crude share; petroleum
  fuels only (gazole, E10, SP95, SP98).
- `mart_fuel_passthrough`: weekly changes, lag 0–3 weeks. Gives the correlation, the slope
  (`regr_slope`, i.e. €/L at the pump per €/L of crude), and separate slopes for rising and
  falling crude weeks (rockets and feathers). It flags `has_enough_history` (≥ 12 weekly
  pairs, var `passthrough_min_weeks`) and `has_enough_for_asymmetry`. The page shows an
  explicit "Pas encore assez d'historique" state until then.

## Tests

- Source freshness: éCO2mix warn 45 min / error 2 h; pump prices warn 75 min / error 3 h;
  Brent and ECB warn 26 h / error 50 h. Dagster exposes these as asset checks.
- Ranges: pump prices 0.8–3.5 €/L for petroleum fuels and 0.3–3.5 for E85/GPLc
  (`assert_fuel_prices_plausible`). Brent 5–250 USD. FX strictly positive
  (`assert_fx_rates_positive`) and 0.5–2. Shares 0–1. Estimated CO2 0–500 g/kWh.
  Correlation −1..1.
- Uniqueness of station + fuel + update time (`observation_key`), of the quarter-hours,
  and of the daily keys.
- Consistency: `assert_power_mix_balanced` checks that consumption equals production +
  exchanges + pumping + batteries within max(150 MW, 3 %).
  `assert_brent_eur_conversion_consistent`, `assert_fuel_daily_stats_ordered`
  (min ≤ median ≤ max), and `assert_fuel_updates_not_in_future` (warn).
- Python: about 20 parser tests (éCO2mix windowing and null slots, fuel filter and
  summary, FRED `.` missing values and header variants, ECB BOM/duplicates/missing values).

## Design decisions

- **Station timestamps are local time.** The feed labels `<fuel>_maj` as `+00:00`, but the
  value is Paris local time. Staging keeps the first 19 characters and reads them with
  `util.try_local_ts`. Each station keeps its own update time; the page shows it next to the
  price.
- **Stale prices.** A price not updated for 7 days (var `fuel_price_stale_days`) is shown
  with a flag in the live view and excluded from medians, both live and daily. Both apply
  the same rule: the reference is the end of the day, or now for the current day.
- **Regional CO2 is an estimate.** RTE publishes a CO2 rate only for France. The estimate
  is national emissions ÷ national combustion output (gas + coal + oil + bioenergy), applied
  to the region's thermal + bioenergy output, divided by regional production. It is labelled
  "estimation" on the page and shown next to the official national rate. It covers
  production only, not imports.
- **Postal codes approximate the Métropole.** The feed has no commune code. Five postal
  codes shared with communes outside the Métropole (69250, 69270, 69290, 69380, 69390)
  are left out.
- **Brent lower bound is 5, not 10 USD.** On 21 April 2020, Brent (EIA) closed at $9.12, a
  real price. A floor of 10 would fail on genuine history.
- **E85/GPLc have their own floor.** E85 trades around €0.70–0.90/L in Lyon, below the
  0.8 floor that suits petroleum fuels.
- **Tax wording.** The page explains that TICPE is a fixed amount per litre and that 20 %
  VAT applies to the price including TICPE. It computes VAT from the observed price
  (price ÷ 6). It quotes no TICPE amount, since this module does not ingest an official
  source for it.
- **FRED networking.** From some hosts FRED fails over IPv6/HTTP/2 with curl. The asset
  uses httpx (HTTP/1.1), which works.

## Integration notes (for whoever wires navigation and docs)

These files were deliberately left untouched:

- Navigation: add a link to `/energie` ("Énergie") in `SiteHeader`.
- `apps/web/src/app/catalogue/page.tsx`: add `energie: "Énergie"` to `CATEGORY_LABELS`
  (the dbt staging folder sets `meta.category: energie`).
- `apps/web/src/app/sante/page.tsx`: add `JOB_LABELS` for `power_mix_live`,
  `fuel_prices_live` and `energy_markets_daily`. Freshness thresholds are already in
  `src/lib/health.ts`.
- README: mention the module, the three jobs and the sources.
- Several pre-existing files still reference `lyon-halosta.fr`: README, `infra/Caddyfile`,
  `infra/.env.example`, the HTTP user agent in `pipelines/lyon_pipelines/resources/http.py`,
  CI `SITE_URL`, `/architecture`, and `PRODUCT.md`. The OpenAPI server entry already uses
  `https://dashboard-lyon.halosta.fr`.

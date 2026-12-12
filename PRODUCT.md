# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: recruiters, hiring managers and tech leads evaluating the author as a data engineer. They arrive from a CV, LinkedIn or GitHub link, skim for a few minutes, usually on desktop, sometimes on a phone between meetings. Their job: decide whether this person can build and run a real data platform.

Secondary (served, not optimised for): Lyon residents who look up live weather, Vélo'v availability or TCL disruptions.

## Product Purpose

lyon-dashboard.halosta.fr ("Lyon Data") is a self-hosted data platform on the Lyon metropolis: TCL public transport, Vélo'v bike share, weather, air quality, nightlife and energy (regional power mix, pump prices against Brent), collected continuously from open data, historised, tested and exposed as live views, history, cross-source analyses, a dataset catalogue, pipeline health and an architecture page.

Success: a visitor leaving after 30 seconds is convinced **the data is real and alive** — collected right now, fresh to the minute, flowing through a working chain. Everything else (skill, rigour, insight about Lyon) follows from that proof.

## Positioning

Not a mock dashboard or a notebook screenshot: the numbers on screen are the current state of the city, produced minutes ago by the author's own pipelines (Dagster → PostgreSQL/PostGIS → dbt → Next.js) running on their own VPS, with freshness, test results and run history exposed publicly next to the data they produce.

## Operating Context

- Routes: `/` live, `/tcl` network, `/energie` energy, `/historique`, `/analyses` (+ `/analyses/jours-speciaux`), `/catalogue`, `/sante`, `/architecture`, `/en` (English overview), `/api` (OpenAPI), `/dbt-docs`.
- Live data refreshes every minute client-side; sources ingest every 2 min to 1 h (reference data and market series daily); dbt marts and their tests run hourly.
- Some sources are not yet configured (OpenAgenda, official Grand Lyon realtime, P+R live) and render empty states; young history makes several analyses show "not enough data yet" states. These states are normal and must look intentional.

## Capabilities and Constraints

- Next.js 16 (cacheComponents), React 19, CSS Modules, Leaflet maps, hand-written accessible SVG charts. No Tailwind.
- Low resource budget: one small VPS (~2 GB RAM), self-hosted everything.
- All copy in French, except `/en`: a two-minute English overview for non-French recruiters (its footer and the header's skip link switch to English; the rest of the chrome stays French).
- Content is data-dense: tables of ~120 TCL lines, 28 raw sources declared in dbt, 13 Dagster jobs, 91 dbt models and 126 data tests (counted 2026-12-12; the site always shows the live count from the last run).

## Brand Commitments

- Official TCL line colours (metro A pink, B blue, C orange, D green, trams, buses…) are kept exactly as published on maps and line badges.
- The site must read as unmistakably Lyon (user decision, 2026-12-08): art direction "Vieux-Lyon & Lumières" — night of the Fête des Lumières for the board, lumignon amber for live figures, Vieux-Lyon façade rose / terracotta / ochre for the platform, a lumignon emblem and a Fourvière + Vieux-Lyon skyline. Authored assets only: never the City of Lyon logo, its coat of arms as a mark, or the ONLYLYON brand.

## Evidence on Hand

- Live production data in PostgreSQL (`marts.*`, `ops.*`): real counts, timestamps, test results, run history.
- README.md documents architecture choices and engineering decisions.
- No testimonials, users, traffic figures or employer endorsements exist; none may be invented.

## Product Principles

1. Freshness is the headline: every figure shows how old it is; liveness must be felt, not stated.
2. Show the machine next to its output: pipeline health and lineage sit one click from every number.
3. Honest states: empty, partial or failing data is shown plainly, never hidden or faked.
4. Scannable in minutes: an evaluator should grasp the scope of the platform without reading every table.

## Accessibility & Inclusion

Charts keep a table alternative ("Voir les données"); status is never colour-only (icon/label + colour).

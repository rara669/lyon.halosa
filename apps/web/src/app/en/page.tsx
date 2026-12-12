import type { Metadata } from "next";
import Link from "next/link";
import { cache, Suspense, type ReactNode } from "react";
import { Board, type BoardRow, type BoardState } from "@/components/board/Board";
import { PageBody, PageHeader, Section } from "@/components/PageHeader";
import { computeFreshness, summarizePipeline, type SourceHealth } from "@/lib/health";
import { getLastDbtRun, getLiveData, getLiveFreshness, getSourceFreshness } from "@/lib/queries";
import { PipelineDiagram } from "./PipelineDiagram";
import { ReaderTabs } from "./ReaderTabs";
import { TimeAgo } from "./TimeAgo";
import styles from "./en.module.css";

const SITE = "https://lyon-dashboard.halosta.fr";
const GITHUB = "https://github.com/rara669/lyon.halosa";
const EMAIL = "halosta.rares@gmail.com";

const TITLE = "Lyon Data, in two minutes";
const DESCRIPTION =
  "A data platform built and run by one student: it collects the city of Lyon's public data every few minutes, checks it, stores it and turns it into live dashboards, analyses and a public API.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: `${SITE}/en` },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE}/en`,
    siteName: "Lyon Data",
    locale: "en_GB",
    type: "website",
    images: [
      {
        url: `${SITE}/screenshot-live.png`,
        alt: "The live page of Lyon Data: a departure board of the city's data, each row stamped with its reading time",
      },
    ],
  },
};

export default function EnglishOverview() {
  return (
    <div lang="en">
      <PageHeader
        title={TITLE}
        board={
          <Suspense fallback={<LiveFallback />}>
            <LiveFigures />
          </Suspense>
        }
      >
        <p className={styles.heroSentence}>
          I built, on my own, a system that collects the city of Lyon&apos;s public data every few
          minutes, checks it, stores it and turns it into live dashboards and analyses.
        </p>
        <p className={styles.byline}>
          <strong>Rares Halosta</strong> · Computer engineering student, EPITA Lyon
        </p>
        <ul className={styles.heroLinks} aria-label="Project links">
          <li>
            <a href={SITE}>Live site</a>
          </li>
          <li>
            <a href={GITHUB}>Source code on GitHub</a>
          </li>
          <li>
            <Link href="/architecture">Architecture</Link>
          </li>
          <li>
            <a href={`mailto:${EMAIL}`}>Email me</a>
          </li>
        </ul>
      </PageHeader>

      <PageBody>
        <Section
          id="read"
          title="Two ways to read this page"
          lede="Both tracks describe the same running system. Pick the one that suits you; you can switch at any time."
        >
          <ReaderTabs
            label="Choose your reading track"
            tabs={[
              {
                id: "for-everyone",
                label: "For everyone",
                hint: "No jargon, two minutes",
                content: <ForEveryone />,
              },
              {
                id: "for-engineers",
                label: "For engineers",
                hint: "Architecture, decisions, numbers",
                content: <ForEngineers />,
              },
            ]}
          />
        </Section>

        <Section id="next" title="What I would do next">
          <ul className={styles.ruledList}>
            <li>
              <strong>Finish the &ldquo;Energy in Lyon&rdquo; analysis.</strong>{" "}
              <Link href="/energie">The module is live</Link>: the region&apos;s electricity mix
              every 15 minutes, and Lyon pump prices against Brent crude converted to euros per
              litre. Its crude-to-pump pass-through analysis needs about 12 weeks of history
              before it says anything reliable; until then the page says so instead of showing a
              fragile number.
            </li>
            <li>
              <strong>Measured air quality.</strong> Add the official monitoring stations (Atmo
              Auvergne-Rhône-Alpes) next to the model-based figures the site shows today.
            </li>
            <li>
              <strong>Park-and-ride occupancy.</strong> The live feed is already stored raw; model
              it once its format is confirmed.
            </li>
            <li>
              <strong>A better bike forecast.</strong> Add the rain expected within the hour to
              the Vélo&apos;v forecast once there is enough history to test it fairly.
            </li>
            <li>
              <strong>Scale the history.</strong> Extend day-by-day partitions to the transport
              tables, then move to native PostgreSQL partitioning as the history grows.
            </li>
          </ul>
        </Section>

        <Section id="learned" title="What I learned">
          <div className={styles.prose}>
            <p>
              <strong>Running a pipeline is harder than writing one.</strong> Getting data in once
              is quick. Keeping it right every few minutes, around the clock, is where most of my
              time went: sources change their format, feeds go quiet, and a small server has
              little memory to spare. That is why raw data is stored untouched and why every
              source has a freshness limit.
            </p>
            <p>
              <strong>Test the data, not only the code.</strong> A job can finish green and still
              produce wrong numbers. Writing tests on the tables themselves, including one that
              checks two independent transport feeds agree, changed how much I trust what I
              publish.
            </p>
            <p>
              <strong>Simple comparisons can mislead.</strong> Rain seems to empty the bike
              stations partly because it rains more at night, when few people ride anyway. I now
              compare like with like (same hour, same kind of day) and judge a forecast against
              the naive &ldquo;nothing changes&rdquo; answer before claiming it works.
            </p>
            <p>
              <strong>&ldquo;Not enough data yet&rdquo; is a valid answer.</strong> Some analyses
              on the site still say so. I prefer that to a convincing chart drawn from a few days
              of history.
            </p>
          </div>
        </Section>

        <Section id="contact" title="Contact">
          <div className={styles.contact}>
            <p className={styles.prose}>
              Thank you for reading. I am a computer engineering student at EPITA Lyon, looking
              for an internship in data or IT. The quickest way to reach me is by email.
            </p>
            <ul className={styles.contactLinks}>
              <li>
                <span className={styles.contactLabel}>Email</span>
                <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
              </li>
              <li>
                <span className={styles.contactLabel}>Code</span>
                <a href={GITHUB}>github.com/rara669/lyon.halosa</a>
              </li>
              <li>
                <span className={styles.contactLabel}>Live site</span>
                <a href={SITE}>lyon-dashboard.halosta.fr</a>
              </li>
            </ul>
          </div>
        </Section>
      </PageBody>
    </div>
  );
}

/* ── Live figures (read from the database at request time) ─────────── */

/**
 * Number of dbt tests in the last full run, shared by every mention on the
 * page (one query per request). null when the database is unavailable: the
 * copy then says "every run" instead of a number that would go stale.
 */
const getDbtRun = cache(getLastDbtRun);

const getTestCount = cache(async (): Promise<number | null> => {
  const dbt = await getDbtRun();
  const tests = dbt?.filter((r) => r.resource_type === "test").length ?? 0;
  return tests > 0 ? tests : null;
});

/** Renders `children(count)` once the count is read, `children(null)` meanwhile. */
function WithTestCount({ children }: { children: (tests: number | null) => ReactNode }) {
  return (
    <Suspense fallback={children(null)}>
      <ResolvedTestCount>{children}</ResolvedTestCount>
    </Suspense>
  );
}

async function ResolvedTestCount({ children }: { children: (tests: number | null) => ReactNode }) {
  return children(await getTestCount());
}

const HEADS = { time: "Read at", label: "Figure", detail: "Detail", state: "State" };

const nf = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

/** Freshness word, computed from ages measured by PostgreSQL (no clock read here). */
function stateOf(h: SourceHealth | undefined): BoardState {
  if (!h || h.tone === "neutral") return { tone: "off", label: "Waiting" };
  if (h.tone === "good") return { tone: "ok", label: "Fresh" };
  return { tone: "late", label: h.tone === "warning" ? "Late" : "Stalled" };
}

function Updated({ date, children }: { date: Date | string | null | undefined; children?: React.ReactNode }) {
  return (
    <>
      {children}
      {children ? " · " : null}
      <TimeAgo date={date} prefix="updated " />
    </>
  );
}

async function LiveFigures() {
  const [live, sources, liveFresh, dbt] = await Promise.all([
    getLiveData(),
    getSourceFreshness(),
    getLiveFreshness(),
    getDbtRun(),
  ]);

  if (!live) {
    return (
      <div className={styles.liveUnavailable}>
        <p className={styles.liveHead}>Live from the database</p>
        <p className={styles.offWord}>Unavailable</p>
        <p>
          The database is not answering right now, so this page shows no figures rather than
          made-up ones. The pipeline keeps collecting in the background; try again in a moment,
          or open the <a href={SITE}>live site</a>.
        </p>
      </div>
    );
  }

  const health = sources && liveFresh ? computeFreshness(sources, liveFresh) : null;
  const byTable = new Map((health ?? []).map((h) => [h.table_name, h]));
  const rows: BoardRow[] = [];

  const velov = live.velov.summary;
  rows.push({
    key: "velov",
    time: velov?.refreshed_at ?? null,
    label: "Bikes available now",
    value: velov ? nf.format(velov.available_bikes) : "––",
    unit: "bikes",
    detail: velov ? (
      <Updated date={velov.refreshed_at}>
        Vélo&apos;v bike share, {nf.format(velov.n_open_stations)} open stations
      </Updated>
    ) : (
      "No bike-share reading yet"
    ),
    state: stateOf(byTable.get("velov_stations")),
  });

  const weather = live.weather.current;
  rows.push({
    key: "weather",
    time: weather?.refreshed_at ?? null,
    label: "Temperature in Lyon",
    value: weather ? nf1.format(weather.temperature_c) : "––",
    unit: "°C",
    detail: weather ? <Updated date={weather.refreshed_at}>Open-Meteo</Updated> : "No weather reading yet",
    state: stateOf(byTable.get("weather_forecast")),
  });

  const tcl = live.tcl.status;
  rows.push({
    key: "tcl",
    time: tcl?.refreshed_at ?? null,
    label: "Bus, tram & metro trips tracked",
    value: tcl ? nf.format(tcl.n_trips) : "––",
    unit: "trips",
    detail: tcl ? (
      <Updated date={tcl.refreshed_at}>
        {tcl.on_time_share != null
          ? `${nf.format(tcl.on_time_share * 100)}% on time`
          : "punctuality not measured yet"}
      </Updated>
    ) : (
      "The real-time transport feed has not reported yet"
    ),
    state: tcl ? stateOf(byTable.get("tcl_rt_trip_updates")) : { tone: "off", label: "Waiting" },
  });

  if (health) {
    const collected = health.filter((h) => h.tone !== "neutral");
    const ok = collected.filter((h) => h.tone === "good").length;
    const latest = collected.reduce<Date | null>(
      (max, h) => (h.last && (!max || h.last > max) ? h.last : max),
      null,
    );
    const notYet = health.length - collected.length;
    rows.push({
      key: "sources",
      time: latest,
      label: "Data sources on time",
      // same count as the French pages (/sante, home): on time out of every source
      value: `${ok}/${health.length}`,
      detail: (
        <>
          Raw feeds within their expected delay
          {notYet > 0 ? ` · ${notYet} not collected yet` : ""} · last delivery{" "}
          <TimeAgo date={latest} />
        </>
      ),
      state:
        collected.length === 0
          ? { tone: "off", label: "Waiting" }
          : ok === collected.length
            ? { tone: "ok", label: "All on time" }
            : { tone: "late", label: `${collected.length - ok} late` },
      href: "/sante",
    });
  }

  if (health && dbt && dbt.length > 0) {
    const p = summarizePipeline(health, dbt);
    rows.push({
      key: "tests",
      time: p.runAt,
      label: "Automatic quality tests passed",
      value: `${p.testsPassed}/${p.tests}`,
      detail: <Updated date={p.runAt}>At the last full run of the data models</Updated>,
      state:
        p.tests > 0 && p.testsPassed === p.tests
          ? { tone: "ok", label: "Tests OK" }
          : { tone: "late", label: "Tests failing" },
      href: "/sante",
    });
  }

  return (
    <div>
      <p className={styles.liveHead}>
        Live from the database: read when this page loaded, each with its age
      </p>
      <Board rows={rows} caption="Live figures from the Lyon Data database" heads={HEADS} valueHead="Value" />
    </div>
  );
}

function LiveFallback() {
  return (
    <div className={styles.liveSkeleton} aria-busy="true">
      Loading live figures from the database…
    </div>
  );
}

/* ── Track 1: for everyone ─────────────────────────────────────────── */

function ForEveryone() {
  return (
    <div className={styles.track}>
      <div className={styles.block}>
        <h3 className={styles.h3}>How it works: a data supply chain</h3>
        <p className={styles.prose}>
          Think of it as a small supply chain, except the raw material is public information
          about the city: bike-share stations, buses and trams, weather, air quality, and the
          region&apos;s electricity and fuel prices.
        </p>
        <WithTestCount>{(tests) => <PipelineDiagram tests={tests} />}</WithTestCount>
        <ol className={styles.stages}>
          <li>
            <strong>Mine (raw ore).</strong> Every 2 to 60 minutes depending on the source,
            small programs collect data from public sources and store each delivery exactly as
            received. If a supplier
            changes its format, nothing is lost and everything can be processed again.
          </li>
          <li>
            <strong>Refine (clean tables).</strong> The raw material is turned into consistent
            tables: dates in the right time zone, numbers as numbers, each stop or station placed
            in its district, and a history that is kept after the raw data is cleared.
          </li>
          <li>
            <strong>Inspect (quality control).</strong>{" "}
            <WithTestCount>
              {(tests) =>
                tests === null
                  ? "Automatic tests check the output at every run"
                  : `${nf.format(tests)} automatic tests check the output at every run`}
            </WithTestCount>
            : no duplicates, no impossible values, nothing older than
            expected, and two independent transport feeds that must agree. A failure sends an
            alert.
          </li>
          <li>
            <strong>Deliver (finished products).</strong> Live pages that refresh every minute,
            analyses (does rain empty the bike stations?), and a free public API that other
            programs can use.
          </li>
        </ol>
      </div>

      <div className={styles.block}>
        <h3 className={styles.h3}>What it shows about me</h3>
        <dl className={styles.traits}>
          <div>
            <dt>Autonomy</dt>
            <dd>
              I designed, built and run the whole system on my own, from the rented server to the
              last chart.
            </dd>
          </div>
          <div>
            <dt>Rigour</dt>
            <dd>
              Every number on the site is tested and stamped with the time it was read, like the
              figures at the top of this page.
            </dd>
          </div>
          <div>
            <dt>Honesty</dt>
            <dd>
              When data is missing, late or too recent to say anything, the site says so plainly
              instead of showing a nice-looking guess.
            </dd>
          </div>
          <div>
            <dt>Ownership</dt>
            <dd>
              I look after it in production: monitoring with alerts, nightly backups that are
              automatically restored to prove they work, and automatic deployment once every
              test passes.
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

/* ── Track 2: for engineers ────────────────────────────────────────── */

const FLOW = [
  {
    step: "Sources",
    tool: "Open data APIs",
    items: [
      "data.grandlyon.com (WFS, rdata)",
      "bus-tracker.fr GTFS-RT",
      "Open-Meteo, CAMS",
      "OpenStreetMap, OpenAgenda",
      "RTE éCO2mix, French fuel prices",
      "Brent (EIA via FRED), ECB rates",
    ],
  },
  {
    step: "Orchestration",
    tool: "Dagster",
    items: ["Python assets", "schedules: 2 min → daily", "sensors, asset checks", "daily partitions"],
  },
  {
    step: "Storage",
    tool: "PostgreSQL 17 + PostGIS",
    items: ["raw · bronze, immutable JSONB", "staging · silver, typed dbt views", "marts · gold, live views, facts, analyses", "ops · catalogue, runs, test results"],
  },
  {
    step: "Serving",
    tool: "Next.js 16",
    items: ["read-only role on marts + ops", "live, history, analyses", "OpenAPI 3.1 JSON API", "health + catalogue pages"],
  },
];

const DECISIONS = [
  {
    title: "Immutable JSONB bronze",
    choice:
      "Every API response is stored as received in raw.<source> (ingested_at, source_url, payload).",
    tradeoff:
      "A source format change never breaks ingestion and every model can be replayed without calling the APIs again. Cost: storage, so high-frequency raw data is purged (7 days for Vélo'v, 2 for TCL departures) once aggregated.",
  },
  {
    title: "Live views over the latest snapshot",
    choice:
      "marts.live_* are views over the latest snapshot (indexed max(id)) instead of waiting for the hourly dbt build.",
    tradeoff:
      "The site shows data that is seconds old. Cost: computed on each request, so live views stay narrow and indexed; heavy aggregations live in hourly tables.",
  },
  {
    title: "Incremental facts that survive purging",
    choice:
      "fct_* tables use delete+insert over the last hour with full_refresh: false; Vélo'v facts are partitioned by day in Dagster (window passed through --vars).",
    tradeoff:
      "History outlives raw retention and a backfill replays exactly the requested days without erasing anything. Cost: a schema change needs a deliberate migration, not a rebuild.",
  },
  {
    title: "dbt contracts on live models",
    choice: "Models read by the home page and the API are contract: enforced (fixed columns and types).",
    tradeoff: "An incompatible change fails CI instead of the website. Cost: more ceremony per column change.",
  },
  {
    title: "Freshness declared once",
    choice:
      "Thresholds live in dbt (_sources.yml); Dagster reads them from the manifest and generates one asset check per raw table, run every 10 minutes by a checks-only job.",
    tradeoff: "One source of truth for what “late” means. Cost: Dagster depends on the dbt manifest format.",
  },
  {
    title: "Alert on state change only",
    choice: "Sensors notify ntfy / Discord once on failure and once on recovery.",
    tradeoff:
      "No alert fatigue from a job that fails every 2 minutes. Cost: an ongoing outage is not repeated, so the current state is read on /sante.",
  },
  {
    title: "Backups that are actually restored",
    choice:
      "Nightly pg_dump, 7 daily + 4 Sunday rotation, off-site S3 copy, and an asset check that restores the fact tables into a throwaway database and compares row counts.",
    tradeoff: "A backup that has never been restored proves nothing. Cost: extra nightly load on a small machine.",
  },
  {
    title: "Forecast backtested against a naive baseline",
    choice:
      "The 1-hour Vélo'v forecast (current state + the station's usual change) is replayed day by day with only the previous days visible (rows between unbounded preceding and 1 preceding) and compared with “same as now”.",
    tradeoff: "A deliberately simple model, chosen because it can be evaluated honestly before it is made smarter.",
  },
  {
    title: "A contract between two sources",
    choice:
      "assert_tcl_rt_delay_matches_gtfs checks on every run that GTFS-RT delays match “estimated − scheduled” from the GTFS timetable.",
    tradeoff:
      "Catches a silent drift in a third-party feed. Cost: depends on a fallback feed (bus-tracker.fr); dbt prefers the official source hour by hour when it has readings.",
  },
];

const NUMBERS = [
  ["13", "scheduled Dagster jobs, from every 2 minutes to daily"],
  ["≈ 460", "Vélo'v stations read every 5 minutes"],
  ["100% / 99%", "real-time trips matched to the GTFS timetable / delay agreement to the minute"],
  ["≈ 800", "line shapes on the TCL network map (159 regular lines plus school and interurban services), simplified by PostGIS from 2.8 MB to 0.5 MB compressed"],
  ["10 min", "between freshness checks on every raw table"],
  ["≈ 1.1 GB", "of RAM at rest for the whole stack (Dagster is most of it), on a single 2 GB VPS"],
] as const;

const STACK = [
  ["Ingestion & orchestration", "Dagster 1.13 (Python 3.13)", "assets, schedules, sensors, lineage, asset checks"],
  ["Storage", "PostgreSQL 17 + PostGIS", "bronze / silver / gold medallion, spatial joins"],
  ["Transformation", "dbt 1.11", "versioned SQL, incremental models, data tests, contracts, docs"],
  ["Presentation", "Next.js 16, React 19, CSS Modules, Leaflet", "live view, TCL network map, accessible SVG charts"],
  ["Infrastructure", "Docker Compose, Caddy, GitHub Actions", "one VPS, automatic HTTPS, CI (lint, pytest, dbt build, Playwright) and SSH deployment"],
] as const;

function ForEngineers() {
  return (
    <div className={styles.track}>
      <div className={styles.block}>
        <h3 className={styles.h3}>Architecture</h3>
        <p className={styles.prose}>
          A medallion platform on one VPS with Docker Compose. Dagster assets pull each source on
          its own schedule and land responses untouched in <code>raw</code>; dbt builds typed{" "}
          <code>staging</code> views and <code>marts</code> (live views, dimensions, incremental
          facts, analyses) and records every model and test result in <code>ops</code>. The
          website connects with a role that can only read <code>marts</code> and{" "}
          <code>ops</code>; no API key is stored in the database.
        </p>
        <ol className={styles.flow}>
          {FLOW.map((s, i) => (
            <li key={s.step} className={styles.flowStage}>
              <p className={styles.flowStep}>
                <span className={styles.flowNum}>{i + 1}</span> {s.step}
              </p>
              <p className={styles.flowTool}>{s.tool}</p>
              <ul>
                {s.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </div>

      <div className={styles.block}>
        <h3 className={styles.h3}>Key decisions and their trade-offs</h3>
        <dl className={styles.decisions}>
          {DECISIONS.map((d) => (
            <div key={d.title}>
              <dt>{d.title}</dt>
              <dd>
                <p>{d.choice}</p>
                <p className={styles.tradeoff}>
                  <span className={styles.tradeoffLabel}>Why / cost</span> {d.tradeoff}
                </p>
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className={styles.block}>
        <h3 className={styles.h3}>In numbers</h3>
        <dl className={styles.numbers}>
          <WithTestCount>
            {(tests) => (
              <div>
                <dt>
                  {tests === null
                    ? "dbt data-quality tests, run on every hourly build and in CI"
                    : "dbt data-quality tests in the last full build (live), run hourly and in CI"}
                </dt>
                <dd>{tests === null ? "Every run" : nf.format(tests)}</dd>
              </div>
            )}
          </WithTestCount>
          {NUMBERS.map(([value, label]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.note}>
          The test count is read from the last dbt run; the other figures come from the project
          README. More live figures are at the top of this page.
        </p>
      </div>

      <div className={styles.block}>
        <h3 className={styles.h3}>Stack</h3>
        <div className={styles.tableWrap}>
          <table className={styles.stack}>
            <caption className="visually-hidden">Technology stack by layer</caption>
            <thead>
              <tr>
                <th scope="col">Layer</th>
                <th scope="col">Tool</th>
                <th scope="col">Role</th>
              </tr>
            </thead>
            <tbody>
              {STACK.map(([layer, tool, role]) => (
                <tr key={layer}>
                  <th scope="row">{layer}</th>
                  <td>{tool}</td>
                  <td>{role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={styles.block}>
        <h3 className={styles.h3}>Go deeper</h3>
        <p className={styles.note}>The rest of the site is in French; the code and README are in English.</p>
        <ul className={styles.deeper}>
          <li>
            <Link href="/architecture">Architecture</Link>: data flow, reliability guarantees, API
          </li>
          <li>
            <Link href="/sante">Pipeline health</Link>: source freshness, Dagster jobs, last dbt run
          </li>
          <li>
            <Link href="/catalogue">Data catalogue</Link>: every table and view by layer, with columns
          </li>
          <li>
            <Link href="/architecture#api">Public API</Link>: endpoints, described by{" "}
            <a href="/api/openapi.json">an OpenAPI 3.1 spec</a>
          </li>
          <li>
            <a href="/dbt-docs">dbt docs</a>: lineage graph, models and tests
          </li>
          <li>
            <a href={GITHUB}>GitHub repository</a>: pipelines, dbt project, infrastructure, CI
          </li>
        </ul>
      </div>
    </div>
  );
}

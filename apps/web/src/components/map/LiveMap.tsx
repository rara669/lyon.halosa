"use client";

// LA carte du site (page Live) : réseau TCL + Vélo'v, en temps réel.
//
// Lisibilité d'abord : fond clair et neutre, peu de calques actifs par défaut
// (métro/tram + Vélo'v), et une hiérarchie visuelle nette :
//   rames de métro (badges)  >  trams/bus en direct (points)  >  lignes  >  arrêts.
// Les données lourdes (lignes de bus, arrêts, parcs relais : ~500 Ko) ne sont
// chargées que si un calque ou un zoom les demande.

import L from "leaflet";
import { useEffect, useId, useMemo, useState } from "react";
import { CircleMarker, GeoJSON, Marker, Pane, Popup, useMap, useMapEvents } from "react-leaflet";
import type {
  NetworkLine,
  RailLine,
  RailTrace,
  RailTrain,
  TclNetwork,
  TclVehicle,
  VelovStation,
} from "@/lib/queries";
import { fmtNumber } from "@/lib/format";
import { prepareTrace, trainPosition, type TrainPosition } from "@/lib/railTrains";
import { BaseMap } from "./BaseMap";
import styles from "./map.module.css";

type LayerKey = "rail" | "velov" | "bus" | "parks";

const VELOV_STATES: {
  key: VelovStation["availability_state"];
  label: string;
  className: string;
}[] = [
  { key: "disponible", label: "Disponible", className: styles.stateGood },
  { key: "vide", label: "Vide", className: styles.stateCritical },
  { key: "pleine", label: "Pleine", className: styles.stateWarning },
  { key: "fermée", label: "Fermée", className: styles.stateNeutral },
];

const STATIONS_MIN_ZOOM = 14; // stations métro/tram
const BUS_STOPS_MIN_ZOOM = 16; // arrêts de bus (6 000 points : seulement de près)

// ── Données ──────────────────────────────────────────────────────────────────

/** Horloge à la seconde (en pause quand l'onglet est caché). */
function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Rames de métro / funiculaire à l'instant présent, avancées chaque seconde. */
function useTrainPositions(trains: RailTrain[], traces: RailTrace[]): TrainPosition[] {
  const prepared = useMemo(
    () => new Map(traces.map((t) => [t.trace_code, prepareTrace(t)])),
    [traces],
  );
  const now = useNow(1000);
  return trains
    .map((train) => trainPosition(train, prepared.get(train.trace_code), now))
    .filter((p): p is TrainPosition => p !== null);
}

/** Trams et bus en direct (GTFS-RT), rafraîchis toutes les 60 s. */
function useVehicles() {
  const [vehicles, setVehicles] = useState<TclVehicle[]>([]);
  useEffect(() => {
    const load = () => {
      if (document.hidden) return;
      fetch("/api/tcl/vehicles", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : []))
        .then(setVehicles)
        .catch(() => undefined);
    };
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);
  return vehicles;
}

/** Réseau complet (bus, arrêts, P+R) : chargé une seule fois, à la première demande. */
function useNetwork(needed: boolean) {
  const [network, setNetwork] = useState<TclNetwork | null>(null);
  const [requested, setRequested] = useState(false);
  if (needed && !requested) setRequested(true);
  useEffect(() => {
    if (!requested) return;
    fetch("/api/tcl/network")
      .then((r) => (r.ok ? r.json() : null))
      .then(setNetwork)
      .catch(() => undefined);
  }, [requested]);
  return network;
}

/** Badge d'une rame : lettre de la ligne sur sa couleur. */
function useTrainIcons(trains: RailTrain[]) {
  const key = [...new Set(trains.map((t) => `${t.line_code}|${t.color_hex ?? ""}`))]
    .sort()
    .join(",");
  return useMemo(() => {
    const icons = new Map<string, L.DivIcon>();
    for (const entry of key ? key.split(",") : []) {
      const [code, color] = entry.split("|");
      // HTML en chaîne (un élément DOM partagé ne s'afficherait que sur UNE rame) ;
      // couleur validée, code de ligne échappé.
      const bg = /^#[0-9a-f]{6}$/i.test(color) ? color : "#52514e";
      const text = code.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
      icons.set(
        code,
        L.divIcon({
          className: styles.trainIcon,
          html: `<span style="background:${bg}">${text}</span>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
          popupAnchor: [0, -11],
        }),
      );
    }
    return icons;
  }, [key]);
}

// ── Petits composants carte ──────────────────────────────────────────────────

function ZoomWatcher({ onZoom }: { onZoom: (z: number) => void }) {
  const map = useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
  return null;
}

/** Recentre la carte sur la ligne recherchée. */
function FitTo({ geometries }: { geometries: GeoJSON.Geometry[] }) {
  const map = useMap();
  useEffect(() => {
    if (geometries.length === 0) return;
    const bounds = L.geoJSON(geometries as never).getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [32, 32] });
  }, [geometries, map]);
  return null;
}

function delayLabel(delay: number | null) {
  if (delay == null) return "Retard inconnu";
  if (Math.abs(delay) < 60) return "À l'heure";
  return delay > 0
    ? `En retard de ${Math.round(delay / 60)} min`
    : `En avance de ${Math.round(-delay / 60)} min`;
}

// ── Carte ────────────────────────────────────────────────────────────────────

export default function LiveMap({
  stations,
  railLines,
  railTraces,
  railTrains,
}: {
  stations: VelovStation[];
  railLines: RailLine[];
  railTraces: RailTrace[];
  railTrains: RailTrain[];
}) {
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({
    rail: true,
    velov: true,
    bus: false,
    parks: false,
  });
  const [zoom, setZoom] = useState(13);
  const [query, setQuery] = useState("");
  const q = query.trim().toUpperCase();
  const searchId = useId();

  const positions = useTrainPositions(railTrains, railTraces);
  const trainIcons = useTrainIcons(railTrains);
  const vehicles = useVehicles();
  const network = useNetwork(
    layers.bus || layers.parks || q !== "" || (layers.rail && zoom >= STATIONS_MIN_ZOOM),
  );

  const prIcon = useMemo(
    () => L.divIcon({ className: styles.prIcon, html: "P+R", iconSize: [28, 16] }),
    [],
  );

  // Recherche : ligne exacte, dans le réseau complet s'il est chargé (bus compris)
  const match: { code: string; label: string; geometry: GeoJSON.Geometry } | null = useMemo(() => {
    if (!q) return null;
    const full = network?.lines.find((l) => l.line_code.toUpperCase() === q);
    if (full) {
      const ends = [full.terminus_a, full.terminus_b].filter(Boolean).join(" ↔ ");
      return {
        code: full.line_code,
        label: `${full.mode_label} ${full.line_code}${ends ? ` · ${ends}` : ""}`,
        geometry: full.geojson,
      };
    }
    const rail = railLines.find((l) => l.line_code.toUpperCase() === q);
    return rail
      ? { code: rail.line_code, label: `${rail.mode_label} ${rail.line_code}`, geometry: rail.geojson }
      : null;
  }, [q, network, railLines]);
  const fitTarget = useMemo(() => (match ? [match.geometry] : []), [match]);
  const dimmed = (code: string | null) => match !== null && code !== match.code;

  const railOrdered = useMemo(
    () =>
      [...railLines].sort(
        (a, b) => (a.mode_label === "Métro" ? 1 : 0) - (b.mode_label === "Métro" ? 1 : 0),
      ),
    [railLines],
  );
  const busLines: NetworkLine[] = useMemo(
    () => network?.lines.filter((l) => l.mode_label === "Bus") ?? [],
    [network],
  );
  const trams = vehicles.filter((v) => v.mode_label === "Tramway");
  const buses = vehicles.filter((v) => v.mode_label !== "Tramway");
  const stops =
    network?.stops.filter((s) =>
      s.is_rail_stop
        ? layers.rail && zoom >= STATIONS_MIN_ZOOM
        : layers.bus && zoom >= BUS_STOPS_MIN_ZOOM,
    ) ?? [];
  // Les stations "disponibles" (la majorité) restent discrètes ; l'information
  // utile — stations vides ou pleines — ressort en taille et en couleur.
  const velovRadius = (state: VelovStation["availability_state"]) => {
    const base = zoom >= 15 ? 5.5 : zoom >= 14 ? 4.5 : 3.5;
    return state === "disponible" ? base - 1 : base + 0.5;
  };
  const velovCounts = Object.fromEntries(
    VELOV_STATES.map((s) => [s.key, stations.filter((st) => st.availability_state === s.key).length]),
  );

  const LAYERS: { key: LayerKey; label: string; count: number | null }[] = [
    { key: "rail", label: "Métro & tram", count: positions.length + trams.length },
    { key: "velov", label: "Vélo'v", count: stations.length },
    { key: "bus", label: "Bus", count: buses.length },
    { key: "parks", label: "Parcs relais", count: network?.parkRides.length ?? null },
  ];

  return (
    <div className={styles.mapShell}>
      <div className={styles.toolbar}>
        <div className={styles.chips} role="group" aria-label="Calques de la carte">
          {LAYERS.map((l) => (
            <button
              key={l.key}
              type="button"
              className={styles.chip}
              aria-pressed={layers[l.key]}
              onClick={() => setLayers((v) => ({ ...v, [l.key]: !v[l.key] }))}
            >
              {l.label}
              {l.count !== null && layers[l.key] && (
                <span className={`${styles.chipCount} tabular`}>{fmtNumber(l.count)}</span>
              )}
            </button>
          ))}
        </div>
        <div className={styles.searchWrap}>
          {/* libellé explicite (for/id) : le placeholder n'est pas un nom accessible */}
          <label htmlFor={searchId} className="visually-hidden">
            Isoler une ligne sur la carte (code de ligne)
          </label>
          <input
            id={searchId}
            className={styles.search}
            type="search"
            placeholder={"Ligne\u00a0: A, T1, C3…"}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <BaseMap label={"Carte en direct\u00a0: métro, tram, bus et Vélo'v"} tall>
        <ZoomWatcher onZoom={setZoom} />
        <FitTo geometries={fitTarget} />
        <Pane name="bus-lines" style={{ zIndex: 405 }} />
        <Pane name="velov" style={{ zIndex: 410 }} />
        <Pane name="rail-lines" style={{ zIndex: 420 }} />
        <Pane name="stops" style={{ zIndex: 430 }} />
        <Pane name="vehicles" style={{ zIndex: 440 }} />

        {/* Lignes de bus (ou la ligne de bus recherchée) */}
        {busLines
          .filter((l) => layers.bus || l.line_code === match?.code)
          .map((l) => (
            <GeoJSON
              key={`${l.line_code}-${match?.code ?? ""}`}
              pane="bus-lines"
              data={l.geojson}
              interactive={false}
              style={{
                color: l.color_hex ?? "#898781",
                weight: match?.code === l.line_code ? 5 : 1.5,
                opacity: dimmed(l.line_code) ? 0.08 : match ? 1 : 0.45,
              }}
            />
          ))}

        {/* Vélo'v */}
        {layers.velov &&
          stations.map((s) => {
            const state =
              VELOV_STATES.find((x) => x.key === s.availability_state) ?? VELOV_STATES[3];
            return (
              <CircleMarker
                // className n'est pas mis à jour par Leaflet : la clé recrée le point
                key={`${s.station_number}-${match ? "faded" : ""}`}
                pane="velov"
                center={[s.latitude, s.longitude]}
                radius={velovRadius(s.availability_state)}
                className={`${state.className} ${
                  match ? styles.faded : s.availability_state === "disponible" ? styles.quiet : ""
                }`}
              >
                <Popup>
                  <strong>{s.station_name}</strong>
                  <br />
                  {fmtNumber(s.available_bikes)} vélos dont {fmtNumber(s.available_ebikes)}{" "}
                  électriques · {fmtNumber(s.available_stands)} places libres
                </Popup>
              </CircleMarker>
            );
          })}

        {/* Métro, funiculaire, tram : le métro par-dessus, plus épais */}
        {railOrdered
          .filter((l) => layers.rail || l.line_code === match?.code)
          .map((line) => {
            const metro = line.mode_label === "Métro";
            return (
              <GeoJSON
                key={`${line.line_code}-${match?.code ?? ""}`}
                pane="rail-lines"
                data={line.geojson}
                style={{
                  color: line.color_hex,
                  weight: metro ? 5 : 2.5,
                  opacity: dimmed(line.line_code) ? 0.12 : metro ? 1 : 0.75,
                  lineCap: "round",
                }}
              >
                <Popup>
                  {line.mode_label} {line.line_code}
                </Popup>
              </GeoJSON>
            );
          })}

        {/* Arrêts : stations métro/tram dès le zoom 14, arrêts de bus de très près */}
        {stops.map((s) => (
          <CircleMarker
            key={s.stop_id}
            pane="stops"
            center={[s.latitude, s.longitude]}
            radius={s.is_rail_stop ? 3.5 : 2.5}
            pathOptions={{ color: "#52514e", weight: 1.5, fillColor: "#ffffff", fillOpacity: 1 }}
          >
            <Popup>
              <strong>{s.stop_name}</strong>
              <br />
              Lignes&nbsp;: {s.line_codes.join(", ")}
              <br />
              <span className={styles.popupMuted}>
                {s.is_accessible ? "Accessible PMR" : "Accessibilité PMR non signalée"}
              </span>
            </Popup>
          </CircleMarker>
        ))}

        {/* Trams et bus en direct */}
        {[...(layers.rail ? trams : []), ...(layers.bus ? buses : [])]
          .filter((v) => !dimmed(v.line_code))
          .map((v) => (
            <CircleMarker
              key={v.vehicle_id}
              pane="vehicles"
              center={[v.latitude, v.longitude]}
              radius={v.mode_label === "Tramway" ? 5 : 4}
              pathOptions={{
                color: "#ffffff",
                weight: 1.5,
                fillColor: v.color_hex ?? "#52514e",
                fillOpacity: 1,
              }}
            >
              <Popup>
                <strong>
                  {v.mode_label ?? "Véhicule"} {v.line_code ?? ""}
                </strong>
                <br />
                {delayLabel(v.delay_s)}
                <br />
                <span className={styles.popupMuted}>Position temps réel</span>
              </Popup>
            </CircleMarker>
          ))}

        {/* Rames de métro (pane des marqueurs : au-dessus de tout) */}
        {layers.rail &&
          positions
            .filter(({ train }) => !dimmed(train.line_code))
            .map(({ train, latLng, nextStop, atStop }) => (
              <Marker
                key={train.trip_id}
                position={latLng}
                icon={trainIcons.get(train.line_code)}
                title={`${train.mode_label ?? "Métro"} ${train.line_code} vers ${train.headsign}`}
                zIndexOffset={1000}
              >
                <Popup>
                  <strong>
                    {train.mode_label ?? "Métro"} {train.line_code}
                  </strong>{" "}
                  → {train.headsign}
                  <br />
                  {atStop ? "À quai ou en approche\u00a0: " : "Prochain arrêt\u00a0: "}
                  {nextStop}
                  <br />
                  <span className={styles.popupMuted}>
                    Position estimée d&apos;après l&apos;horaire
                  </span>
                </Popup>
              </Marker>
            ))}

        {layers.parks &&
          network?.parkRides.map((p) => (
            <Marker
              key={p.park_ride_id}
              position={[p.latitude, p.longitude]}
              icon={prIcon}
              title={`Parc relais ${p.park_ride_name}`}
            >
              <Popup>
                <strong>Parc relais {p.park_ride_name}</strong>
                <br />
                {fmtNumber(p.capacity)} places dont {fmtNumber(p.accessible_spaces)} PMR
                {p.opening_hours && (
                  <>
                    <br />
                    <span className={styles.popupMuted}>{p.opening_hours}</span>
                  </>
                )}
              </Popup>
            </Marker>
          ))}
      </BaseMap>

      {/* Résultat de la recherche annoncé aux lecteurs d'écran (région toujours présente) */}
      <p className="visually-hidden" role="status">
        {match ? `Ligne isolée\u00a0: ${match.label}` : q ? `Aucune ligne «\u00a0${query.trim()}\u00a0».` : ""}
      </p>

      {/* Légende : une ligne, seulement pour ce qui est affiché */}
      <div className={styles.keyRow}>
        {match && <span className={styles.keyMatch}>{match.label}</span>}
        {q && !match && <span>Aucune ligne «&nbsp;{query.trim()}&nbsp;».</span>}
        {layers.rail && (
          <>
            <span className={styles.keyItem}>
              <span className={styles.keyTrain} aria-hidden="true">
                A
              </span>
              Rame de métro (position estimée)
            </span>
            <span className={styles.keyItem}>
              <span className={styles.keyVehicle} aria-hidden="true" />
              Tram{layers.bus ? " ou bus" : ""} en direct
            </span>
          </>
        )}
        {layers.velov &&
          VELOV_STATES.slice(0, 3).map((s) => (
            <span key={s.key} className={styles.keyItem}>
              <span className={`${styles.legendDot} ${s.className}`} aria-hidden="true" />
              Vélo&apos;v {s.label.toLowerCase()}{" "}
              <span className={`${styles.keyCount} tabular`}>{velovCounts[s.key]}</span>
            </span>
          ))}
      </div>
      {layers.rail && (
        <p className={styles.hint}>
          La position réelle des rames de métro n&apos;est pas publiée&nbsp;: elle est estimée
          chaque seconde d&apos;après l&apos;horaire TCL (service adapté en cas de grève ou de
          travaux). Trams et bus&nbsp;: positions temps réel (GTFS-RT). Stations visibles en
          zoomant.
        </p>
      )}
    </div>
  );
}

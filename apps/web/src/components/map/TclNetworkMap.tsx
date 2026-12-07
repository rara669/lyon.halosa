"use client";

import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import { CircleMarker, GeoJSON, Marker, Popup, useMap, useMapEvents } from "react-leaflet";
import type { NetworkLine, TclNetwork, TclVehicle } from "@/lib/queries";
import { fmtNumber } from "@/lib/format";
import { BaseMap } from "./BaseMap";
import styles from "./map.module.css";

type ModeKey = "rail" | "tram" | "bus";

const MODES: { key: ModeKey; label: string; modes: string[] }[] = [
  { key: "rail", label: "Métro et funiculaire", modes: ["Métro", "Funiculaire"] },
  { key: "tram", label: "Tramway", modes: ["Tramway"] },
  { key: "bus", label: "Bus", modes: ["Bus"] },
];

const STOPS_MIN_ZOOM = 15; // en dessous, 6 000 arrêts ne seraient qu'un nuage illisible

/** Popup construite avec textContent : les noms viennent de l'API, jamais d'innerHTML. */
function linePopup(line: NetworkLine) {
  const el = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = `${line.mode_label} ${line.line_code}`;
  el.append(title);
  if (line.terminus_a || line.terminus_b) {
    el.append(document.createElement("br"));
    el.append(document.createTextNode([line.terminus_a, line.terminus_b].filter(Boolean).join(" ↔ ")));
  }
  return el;
}

function ZoomWatcher({ onZoom }: { onZoom: (z: number) => void }) {
  const map = useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
  return null;
}

/** Recentre la carte sur la ligne recherchée. */
function FitTo({ lines }: { lines: NetworkLine[] }) {
  const map = useMap();
  useEffect(() => {
    if (lines.length === 0) return;
    const bounds = L.geoJSON(lines.map((l) => l.geojson) as GeoJSON.Geometry[] as never).getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24] });
  }, [lines, map]);
  return null;
}

export default function TclNetworkMap() {
  const [network, setNetwork] = useState<TclNetwork | null>(null);
  const [error, setError] = useState(false);
  const [visible, setVisible] = useState<Record<ModeKey, boolean>>({
    rail: true,
    tram: true,
    bus: true,
  });
  const [showStops, setShowStops] = useState(true);
  const [showParks, setShowParks] = useState(true);
  const [showVehicles, setShowVehicles] = useState(true);
  const [vehicles, setVehicles] = useState<TclVehicle[]>([]);
  const [zoom, setZoom] = useState(13);
  const [query, setQuery] = useState("");

  useEffect(() => {
    fetch("/api/tcl/network")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setNetwork)
      .catch(() => setError(true));
  }, []);

  // Véhicules en direct : rafraîchis toutes les 60 s (le flux change toutes les 2 min).
  useEffect(() => {
    const load = () =>
      fetch("/api/tcl/vehicles", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : []))
        .then(setVehicles)
        .catch(() => undefined);
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);

  const q = query.trim().toUpperCase();
  const matches = useMemo(
    () => (network && q ? network.lines.filter((l) => l.line_code.toUpperCase() === q) : []),
    [network, q],
  );

  const shown = useMemo(() => {
    if (!network) return { bus: [], other: [] };
    const allowed = new Set(MODES.filter((m) => visible[m.key]).flatMap((m) => m.modes));
    const lines = network.lines.filter((l) => allowed.has(l.mode_label));
    return {
      // bus dessinés en premier : métro et tram restent au-dessus
      bus: lines.filter((l) => !l.is_rail && l.mode_label === "Bus"),
      other: lines.filter((l) => l.mode_label !== "Bus"),
    };
  }, [network, visible]);

  const prIcon = useMemo(
    () => L.divIcon({ className: styles.prIcon, html: "P+R", iconSize: [30, 18] }),
    [],
  );

  if (error) return <p className={styles.hint}>Impossible de charger la carte du réseau.</p>;

  const highlighted = new Set(matches.map((l) => l.line_code));
  const dim = highlighted.size > 0;
  const style = (line: NetworkLine) => ({
    color: line.color_hex ?? "#898781",
    weight: highlighted.has(line.line_code) ? 6 : line.is_rail ? 4 : 2,
    opacity: dim && !highlighted.has(line.line_code) ? 0.12 : line.is_rail ? 0.95 : 0.55,
  });

  const stops =
    network && showStops
      ? network.stops.filter((s) => s.is_rail_stop || zoom >= STOPS_MIN_ZOOM)
      : [];

  return (
    <div className={styles.withLegend}>
      <BaseMap label="Carte complète du réseau TCL" preferCanvas tall>
        <ZoomWatcher onZoom={setZoom} />
        <FitTo lines={matches} />
        {/* key : force le redessin quand le filtre ou la recherche change */}
        {shown.bus.length > 0 && (
          <GeoJSON
            key={`bus-${q}`}
            data={{
              type: "FeatureCollection",
              features: shown.bus.map((l) => ({ type: "Feature", properties: l, geometry: l.geojson })),
            } as GeoJSON.FeatureCollection}
            style={(f) => style(f?.properties as NetworkLine)}
            onEachFeature={(f, layer) => layer.bindPopup(() => linePopup(f.properties as NetworkLine))}
          />
        )}
        {shown.other.length > 0 && (
          <GeoJSON
            key={`rail-${q}-${shown.other.length}`}
            data={{
              type: "FeatureCollection",
              features: shown.other.map((l) => ({ type: "Feature", properties: l, geometry: l.geojson })),
            } as GeoJSON.FeatureCollection}
            style={(f) => style(f?.properties as NetworkLine)}
            onEachFeature={(f, layer) => layer.bindPopup(() => linePopup(f.properties as NetworkLine))}
          />
        )}
        {stops.map((s) => (
          <CircleMarker
            key={s.stop_id}
            center={[s.latitude, s.longitude]}
            radius={s.is_rail_stop ? 4 : 2.5}
            pathOptions={{
              color: "#52514e",
              weight: s.is_rail_stop ? 2 : 1,
              fillColor: s.is_rail_stop ? "#ffffff" : "#898781",
              fillOpacity: 1,
            }}
          >
            <Popup>
              <strong>{s.stop_name}</strong>
              <br />
              Lignes : {s.line_codes.join(", ")}
              <br />
              <span className={styles.popupMuted}>
                {s.is_accessible ? "Accessible PMR" : "Accessibilité PMR non signalée"}
              </span>
            </Popup>
          </CircleMarker>
        ))}
        {showVehicles &&
          vehicles.map((v) => (
            <CircleMarker
              key={v.vehicle_id}
              center={[v.latitude, v.longitude]}
              radius={5}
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
                {v.delay_s == null
                  ? "Retard inconnu"
                  : Math.abs(v.delay_s) < 60
                    ? "À l'heure"
                    : v.delay_s > 0
                      ? `En retard de ${Math.round(v.delay_s / 60)} min`
                      : `En avance de ${Math.round(-v.delay_s / 60)} min`}
              </Popup>
            </CircleMarker>
          ))}
        {showParks &&
          network?.parkRides.map((p) => (
            <Marker key={p.park_ride_id} position={[p.latitude, p.longitude]} icon={prIcon}>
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

      <div className={styles.legend}>
        <label>
          <span className="visually-hidden">Rechercher une ligne</span>
          <input
            className={styles.search}
            type="search"
            placeholder="Ligne : A, T1, C3, 86…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            list="tcl-lines"
          />
        </label>
        <datalist id="tcl-lines">
          {network?.lines.map((l) => <option key={l.line_code} value={l.line_code} />)}
        </datalist>
        {q && (
          <p className={styles.hint}>
            {matches.length > 0
              ? `${matches[0].mode_label} ${matches[0].line_code} : ${[matches[0].terminus_a, matches[0].terminus_b].filter(Boolean).join(" ↔ ")}`
              : "Aucune ligne de ce nom."}
          </p>
        )}
        <ul>
          {MODES.map((m) => {
            const n = network?.lines.filter((l) => m.modes.includes(l.mode_label)).length;
            return (
              <li key={m.key}>
                <label className={styles.toggle}>
                  <input
                    type="checkbox"
                    checked={visible[m.key]}
                    onChange={(e) => setVisible((v) => ({ ...v, [m.key]: e.target.checked }))}
                  />
                  <span className={styles.lineKey} aria-hidden="true" />
                  {m.label} <span className="tabular">{n ?? "…"}</span>
                </label>
              </li>
            );
          })}
          <li>
            <label className={styles.toggle}>
              <input type="checkbox" checked={showStops} onChange={(e) => setShowStops(e.target.checked)} />
              Arrêts
            </label>
          </li>
          <li>
            <label className={styles.toggle}>
              <input
                type="checkbox"
                checked={showVehicles}
                onChange={(e) => setShowVehicles(e.target.checked)}
              />
              Véhicules en direct <span className="tabular">{vehicles.length || "…"}</span>
            </label>
          </li>
          <li>
            <label className={styles.toggle}>
              <input type="checkbox" checked={showParks} onChange={(e) => setShowParks(e.target.checked)} />
              Parcs relais <span className="tabular">{network?.parkRides.length ?? "…"}</span>
            </label>
          </li>
        </ul>
        <p className={styles.hint}>
          Couleurs officielles des lignes. Stations métro/tram toujours visibles ; arrêts de bus à
          partir du zoom {STOPS_MIN_ZOOM}. Véhicules : positions temps réel (GTFS-RT
          bus-tracker.fr), cliquez pour voir le retard.
        </p>
      </div>
    </div>
  );
}

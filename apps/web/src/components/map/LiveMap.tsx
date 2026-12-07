"use client";

import { useState } from "react";
import { CircleMarker, GeoJSON, Popup } from "react-leaflet";
import type { RailLine, VelovStation } from "@/lib/queries";
import { fmtNumber } from "@/lib/format";
import { BaseMap } from "./BaseMap";
import styles from "./map.module.css";

const STATES: { key: VelovStation["availability_state"]; label: string; className: string }[] = [
  { key: "disponible", label: "Disponible", className: styles.stateGood },
  { key: "vide", label: "Vide (0 vélo)", className: styles.stateCritical },
  { key: "pleine", label: "Pleine (0 place)", className: styles.stateWarning },
  { key: "fermée", label: "Fermée", className: styles.stateNeutral },
];

export default function LiveMap({
  stations,
  railLines,
}: {
  stations: VelovStation[];
  railLines: RailLine[];
}) {
  const [showStations, setShowStations] = useState(true);
  const [showLines, setShowLines] = useState(true);
  const counts = Object.fromEntries(
    STATES.map((s) => [s.key, stations.filter((st) => st.availability_state === s.key).length]),
  );

  return (
    <div className={styles.withLegend}>
      <BaseMap label="Carte live : lignes de métro et tram, stations Vélo'v">
        {showLines &&
          railLines.map((line) => (
            <GeoJSON
              key={line.line_code}
              data={line.geojson}
              style={{ color: line.color_hex, weight: 3, opacity: 0.85 }}
            >
              <Popup>
                {line.mode_label} {line.line_code}
              </Popup>
            </GeoJSON>
          ))}
        {showStations &&
          stations.map((s) => {
            const state = STATES.find((x) => x.key === s.availability_state) ?? STATES[3];
            return (
              <CircleMarker
                key={s.station_number}
                center={[s.latitude, s.longitude]}
                radius={5}
                className={state.className}
              >
                <Popup>
                  <strong>{s.station_name}</strong>
                  <br />
                  {fmtNumber(s.available_bikes)} vélos dont {fmtNumber(s.available_ebikes)}{" "}
                  électriques · {fmtNumber(s.available_stands)} places libres
                  <br />
                  <span className={styles.popupMuted}>{state.label}</span>
                </Popup>
              </CircleMarker>
            );
          })}
      </BaseMap>
      <div className={styles.legend}>
        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={showStations}
            onChange={(e) => setShowStations(e.target.checked)}
          />
          Stations Vélo&apos;v
        </label>
        <ul>
          {STATES.map((s) => (
            <li key={s.key}>
              <span className={`${styles.legendDot} ${s.className}`} aria-hidden="true" />
              {s.label} <span className="tabular">{counts[s.key]}</span>
            </li>
          ))}
        </ul>
        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={showLines}
            onChange={(e) => setShowLines(e.target.checked)}
          />
          Métro, funiculaire, tram
        </label>
      </div>
    </div>
  );
}

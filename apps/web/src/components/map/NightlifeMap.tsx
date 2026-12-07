"use client";

import { useState } from "react";
import { CircleMarker, Popup } from "react-leaflet";
import type { NightlifeVenue } from "@/lib/queries";
import { BaseMap } from "./BaseMap";
import styles from "./map.module.css";

// Trois catégories → trois premières couleurs de la palette (validées entre elles).
const TYPES: { key: NightlifeVenue["venue_type"]; label: string; className: string }[] = [
  { key: "nightclub", label: "Boîtes de nuit", className: styles.series1 },
  { key: "bar", label: "Bars", className: styles.series2 },
  { key: "pub", label: "Pubs", className: styles.series3 },
];

export default function NightlifeMap({ venues }: { venues: NightlifeVenue[] }) {
  const [visible, setVisible] = useState<Record<string, boolean>>({
    nightclub: true,
    bar: true,
    pub: true,
  });

  // Les boîtes de nuit (rares) sont dessinées en dernier pour rester visibles.
  const ordered = [...venues].sort(
    (a, b) => (a.venue_type === "nightclub" ? 1 : 0) - (b.venue_type === "nightclub" ? 1 : 0),
  );

  return (
    <div className={styles.withLegend}>
      <BaseMap label="Carte des lieux de vie nocturne" zoom={14}>
        {ordered
          .filter((v) => visible[v.venue_type])
          .map((v) => {
            const type = TYPES.find((t) => t.key === v.venue_type) ?? TYPES[1];
            return (
              <CircleMarker
                key={v.osm_id}
                center={[v.latitude, v.longitude]}
                radius={v.venue_type === "nightclub" ? 6 : 4}
                className={type.className}
              >
                <Popup>
                  <strong>{v.venue_name ?? "Sans nom"}</strong>
                  <br />
                  {v.venue_type_label} · {v.zone_name}
                </Popup>
              </CircleMarker>
            );
          })}
      </BaseMap>
      <div className={styles.legend}>
        <ul>
          {TYPES.map((t) => (
            <li key={t.key}>
              <label className={styles.toggle}>
                <input
                  type="checkbox"
                  checked={visible[t.key]}
                  onChange={(e) => setVisible((v) => ({ ...v, [t.key]: e.target.checked }))}
                />
                <span className={`${styles.legendDot} ${t.className}`} aria-hidden="true" />
                {t.label}{" "}
                <span className="tabular">
                  {venues.filter((v) => v.venue_type === t.key).length}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <p className={styles.popupMuted}>Source : OpenStreetMap (ODbL)</p>
      </div>
    </div>
  );
}

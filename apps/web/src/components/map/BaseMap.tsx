"use client";

// Fond de carte commun. Leaflet touche à `window` : ce fichier n'est jamais
// rendu côté serveur (il est chargé via next/dynamic + ssr: false).
import { MapContainer, TileLayer, ZoomControl } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import styles from "./map.module.css";

export const LYON_CENTER: [number, number] = [45.758, 4.842];

/** Fond OpenStreetMap atténué par un filtre CSS (neutre en clair, inversé en
 *  sombre : voir .tiles dans map.module.css) pour que les données passent devant. */
export function BaseMap({
  children,
  zoom = 13,
  label,
  preferCanvas = false,
  tall = false,
}: {
  children: React.ReactNode;
  zoom?: number;
  label: string;
  /** rendu canvas : indispensable au-delà de quelques milliers d'objets */
  preferCanvas?: boolean;
  tall?: boolean;
}) {
  return (
    <div className={styles.frame} role="region" aria-label={label}>
      <MapContainer
        center={LYON_CENTER}
        zoom={zoom}
        className={`${styles.map} ${tall ? styles.tall : ""}`}
        scrollWheelZoom={false}
        preferCanvas={preferCanvas}
        zoomControl={false}
      >
        {/* boutons de zoom nommés en français (Leaflet : « Zoom in / out » par défaut) */}
        <ZoomControl zoomInTitle="Zoom avant" zoomOutTitle="Zoom arrière" />
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          className={styles.tiles}
          maxZoom={19}
        />
        {children}
      </MapContainer>
    </div>
  );
}

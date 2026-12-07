"use client";

// `ssr: false` n'est autorisé que dans un composant client : ce fichier sert
// de pont entre les pages (serveur) et Leaflet (navigateur uniquement).
import dynamic from "next/dynamic";
import styles from "./map.module.css";

const placeholder = () => <div className={styles.placeholder} aria-busy="true" />;

export const LiveMap = dynamic(() => import("./LiveMap"), { ssr: false, loading: placeholder });
export const NightlifeMap = dynamic(() => import("./NightlifeMap"), {
  ssr: false,
  loading: placeholder,
});
export const TclNetworkMap = dynamic(() => import("./TclNetworkMap"), {
  ssr: false,
  loading: placeholder,
});

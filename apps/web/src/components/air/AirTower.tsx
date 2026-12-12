"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { AQI_BANDS, type AirDay } from "@/lib/airBands";
import styles from "./AirTower.module.css";

const STEP_MS = 650;

/** Fenêtres de la tour : quelques-unes allumées, toujours les mêmes (pas d'écart d'hydratation). */
const WINDOWS = Array.from({ length: 13 }, (_, row) =>
  Array.from({ length: 4 }, (_, col) => ({ row, col, lit: (row * 7 + col * 3) % 5 === 0 })),
).flat();

/**
 * La tour de l'air : clin d'œil à la tour Oxygène de la Part-Dieu, dont le sommet s'illumine
 * selon la qualité de l'air. Ici, le sommet prend la couleur de chaque jour de la période,
 * et l'historique se rejoue jour par jour.
 */
export function AirTower({ days }: { days: AirDay[] }) {
  const last = days.length - 1;
  const [index, setIndex] = useState(last);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setIndex((i) => {
        if (i >= last) {
          setPlaying(false);
          return last;
        }
        return i + 1;
      });
    }, STEP_MS);
    return () => clearInterval(id);
  }, [playing, last]);

  const day = days[Math.min(index, last)];
  const band = AQI_BANDS[day.band];
  const isToday = index === last;

  const togglePlay = () => {
    if (playing) return setPlaying(false);
    if (index >= last) setIndex(0); // rejouer depuis le début de la période
    setPlaying(true);
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.stage} style={{ "--aqi": band.color } as CSSProperties}>
        <svg
          className={styles.tower}
          viewBox="0 0 140 300"
          role="img"
          aria-label={`Tour illuminée : air ${band.label.toLowerCase()} le ${day.label}`}
        >
          <defs>
            <filter id="air-glow" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="9" />
            </filter>
            <linearGradient id="air-shaft" x1="0" x2="1">
              <stop offset="0" stopColor="#332c55" />
              <stop offset="0.55" stopColor="#262043" />
              <stop offset="1" stopColor="#1f1a38" />
            </linearGradient>
          </defs>

          {/* halo du sommet, relancé à chaque changement de jour */}
          <ellipse key={`halo-${index}`} className={styles.halo} cx="70" cy="44" rx="40" ry="34" filter="url(#air-glow)" />

          {/* immeubles voisins de la Part-Dieu */}
          <path className={styles.city} d="M0 300V236h18v-14h16v78Zm106 0v-58h14v-22h20v80Z" />

          {/* fût, légèrement effilé */}
          <path d="M50 296 54 70h32l4 226Z" fill="url(#air-shaft)" stroke="var(--board-rule)" strokeWidth="1" />
          {WINDOWS.map((w) => (
            <rect
              key={`${w.row}-${w.col}`}
              x={57.5 + w.col * 7}
              y={84 + w.row * 15.5}
              width="4"
              height="7"
              rx="0.6"
              className={w.lit ? styles.lit : styles.window}
            />
          ))}

          {/* sommet en voile : la partie qui s'illumine */}
          <path
            key={`crown-${index}`}
            className={styles.crown}
            d="M54 72V48c0-14 7-25 16-31 9 6 16 17 16 31v24Z"
          />
          <path d="M70 17V4" stroke="var(--board-head)" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="0" x2="140" y1="299" y2="299" stroke="var(--board-rule)" strokeWidth="2" />
        </svg>

        <div className={styles.readout} aria-live={playing ? "off" : "polite"}>
          <p className={styles.date}>{isToday ? `Aujourd'hui · ${day.label}` : day.label}</p>
          <p className={styles.value}>
            <span className={styles.figure}>{Math.round(day.max)}</span>
            <span className={styles.unit}>indice max.</span>
          </p>
          <p className={styles.band}>
            <span className={styles.swatch} aria-hidden="true" />
            Air {band.label.toLowerCase()}
          </p>
          <p className={styles.meaning}>{band.meaning}</p>
          <p className={styles.meta}>
            Moyenne {Math.round(day.mean)} · {day.hours} h relevée{day.hours > 1 ? "s" : ""}
            {isToday && day.hours < 24 ? " (journée en cours)" : ""}
          </p>
        </div>
      </div>

      <div className={styles.controls}>
        <button type="button" className={styles.play} onClick={togglePlay} aria-pressed={playing} disabled={last < 1}>
          <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span>
          {playing ? "Pause" : "Rejouer la période"}
        </button>
        <input
          type="range"
          className={styles.slider}
          min={0}
          max={last}
          value={index}
          disabled={last < 1}
          onChange={(e) => {
            setPlaying(false);
            setIndex(Number(e.target.value));
          }}
          aria-label="Jour affiché"
          aria-valuetext={`${day.label} : air ${band.label.toLowerCase()}, indice ${Math.round(day.max)}`}
        />
      </div>

      {/* frise des jours : la période d'un coup d'œil (le curseur est la commande accessible) */}
      <ol className={styles.strip} aria-hidden="true">
        {days.map((d, i) => (
          <li
            key={d.day}
            className={i === index ? styles.current : undefined}
            style={{ background: AQI_BANDS[d.band].color }}
            title={`${d.label} : air ${AQI_BANDS[d.band].label.toLowerCase()} (${Math.round(d.max)})`}
            onClick={() => {
              setPlaying(false);
              setIndex(i);
            }}
          />
        ))}
      </ol>
    </div>
  );
}

/** La tour et sa légende, côte à côte (empilées sur mobile). */
export function AirTowerPanel({ days }: { days: AirDay[] }) {
  return (
    <div className={styles.layout}>
      <AirTower days={days} />
      <AirTowerLegend />
    </div>
  );
}

/** Légende : ce que veut dire la couleur du sommet. */
export function AirTowerLegend() {
  return (
    <div className={styles.legend}>
      <h3 className={styles.legendTitle}>Que veut dire la couleur ?</h3>
      <ul className={styles.legendList}>
        {AQI_BANDS.map((b) => (
          <li key={b.key}>
            <span className={styles.legendSwatch} style={{ background: b.color }} aria-hidden="true" />
            <span className={styles.legendName}>
              {b.label} <span className={styles.legendRange}>{b.range}</span>
            </span>
            <span className={styles.legendMeaning}>{b.meaning}</span>
          </li>
        ))}
      </ul>
      <p className={styles.legendNote}>
        La couleur d&apos;un jour est celle de son <strong>heure la plus polluée</strong> : une
        journée n&apos;est «&nbsp;bonne&nbsp;» que si elle l&apos;a été du matin au soir. Échelle et couleurs
        de l&apos;indice européen de qualité de l&apos;air (Agence européenne pour
        l&apos;environnement), sur des valeurs modélisées (Copernicus CAMS).
      </p>
    </div>
  );
}

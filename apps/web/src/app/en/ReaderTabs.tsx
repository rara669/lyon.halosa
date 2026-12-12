"use client";

import { useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import styles from "./en.module.css";

export type ReaderTab = {
  /** also the URL hash (/en#for-engineers opens that track) */
  id: string;
  label: string;
  hint: string;
  content: ReactNode;
};

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
const readHash = () => decodeURIComponent(window.location.hash.slice(1));
const serverHash = () => "";

/**
 * Two reading tracks as an accessible tab set (WAI-ARIA tabs pattern):
 * arrow keys / Home / End move between tabs, one tab stop, panels are
 * focusable. Both panels are rendered on the server, so every word is in the
 * HTML; only the inactive one is hidden.
 */
export function ReaderTabs({ tabs, label }: { tabs: ReaderTab[]; label: string }) {
  const hash = useSyncExternalStore(subscribe, readHash, serverHash);
  const hashTab = tabs.some((t) => t.id === hash) ? hash : null;
  const [chosen, setChosen] = useState<string>(tabs[0].id);
  const [seenHash, setSeenHash] = useState<string | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  // A link to /en#for-engineers selects that track; other anchors leave the choice alone.
  if (hashTab !== seenHash) {
    setSeenHash(hashTab);
    if (hashTab) setChosen(hashTab);
  }

  function select(index: number, focus = false) {
    const tab = tabs[index];
    setChosen(tab.id);
    // keep the URL shareable without scrolling; tell the hash store it moved
    window.history.replaceState(null, "", `#${tab.id}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    if (focus) buttons.current[index]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = tabs.length - 1;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? index === last ? 0 : index + 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? index === 0 ? last : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    select(next, true);
  }

  return (
    <div className={styles.tabs}>
      <div role="tablist" aria-label={label} className={styles.tablist}>
        {tabs.map((t, i) => {
          const selected = t.id === chosen;
          return (
            <button
              key={t.id}
              ref={(el) => {
                buttons.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={selected}
              aria-controls={t.id}
              tabIndex={selected ? 0 : -1}
              className={styles.tab}
              onClick={() => select(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              <span className={styles.tabLabel}>{t.label}</span>
              <span className={styles.tabHint}>{t.hint}</span>
            </button>
          );
        })}
      </div>
      {tabs.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={t.id}
          aria-labelledby={`tab-${t.id}`}
          hidden={t.id !== chosen}
          tabIndex={0}
          className={styles.panel}
        >
          {t.content}
        </div>
      ))}
    </div>
  );
}

/**
 * Pictogrammes météo dessinés (trait 1,6 px), à la place des emojis stockés
 * dans le seed dbt `weather_codes` : on lit l'emoji comme une clé.
 */
type Kind = "sun" | "partly" | "cloud" | "fog" | "showers" | "rain" | "snow" | "storm";

const BY_EMOJI: Record<string, Kind> = {
  "☀️": "sun",
  "🌤️": "partly",
  "⛅": "partly",
  "☁️": "cloud",
  "🌫️": "fog",
  "🌦️": "showers",
  "🌧️": "rain",
  "🌨️": "snow",
  "❄️": "snow",
  "⛈️": "storm",
};

const SUN = (
  <g>
    <circle cx="9" cy="9" r="3.4" />
    <path d="M9 1.8v1.8M9 14.4v1.8M1.8 9h1.8M14.4 9h1.8M3.9 3.9l1.3 1.3M12.8 12.8l1.3 1.3M3.9 14.1l1.3-1.3M12.8 5.2l1.3-1.3" />
  </g>
);
const CLOUD = <path d="M6.5 19h10a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6-1.2A4 4 0 0 0 6.5 19Z" />;

const SHAPES: Record<Kind, React.ReactNode> = {
  sun: <g transform="translate(3 3)">{SUN}</g>,
  partly: (
    <>
      <g transform="translate(-1 -1) scale(0.8)">{SUN}</g>
      {CLOUD}
    </>
  ),
  cloud: CLOUD,
  fog: <path d="M4 9h16M2 13h18M5 17h14M8 21h9" />,
  showers: (
    <>
      <g transform="translate(-1 -2) scale(0.75)">{SUN}</g>
      <g transform="translate(0 -3)">{CLOUD}</g>
      <path d="M9 19l-1 3M14 19l-1 3" />
    </>
  ),
  rain: (
    <>
      <g transform="translate(0 -4)">{CLOUD}</g>
      <path d="M8 18l-1.2 3.5M12 18l-1.2 3.5M16 18l-1.2 3.5" />
    </>
  ),
  snow: (
    <>
      <g transform="translate(0 -4)">{CLOUD}</g>
      <path d="M8 19.5h.01M12 21h.01M16 19.5h.01M10 22.5h.01M14 22.5h.01" strokeWidth="2.4" />
    </>
  ),
  storm: (
    <>
      <g transform="translate(0 -4)">{CLOUD}</g>
      <path d="M12.5 15.5 10 19.5h3l-2 4" />
    </>
  ),
};

export function WeatherIcon({
  emoji,
  label,
  size = 22,
}: {
  emoji: string | null | undefined;
  label?: string | null;
  size?: number;
}) {
  const kind = emoji ? BY_EMOJI[emoji] : undefined;
  if (!kind) return <span style={{ width: size, height: size, display: "inline-block" }} aria-hidden="true" />;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label ?? undefined}
      aria-hidden={label ? undefined : true}
    >
      {SHAPES[kind]}
    </svg>
  );
}

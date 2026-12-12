import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  fmtAgo,
  fmtBytes,
  fmtDate,
  fmtDateTime,
  fmtEuroLitre,
  fmtNumber,
  fmtPercent,
  fmtSigned,
  fmtTime,
  formatter,
} from "./format.ts";

// Intl fr-FR sépare les milliers par une espace fine insécable (U+202F) :
// on normalise toutes les espaces pour garder des attentes lisibles.
const plain = (s: string) => s.replace(/[  ]/g, " ");

describe("fmtNumber", () => {
  test("formats in French with the requested precision", () => {
    assert.equal(plain(fmtNumber(1234.56, 1)), "1 234,6");
    assert.equal(plain(fmtNumber(2172)), "2 172");
    assert.equal(fmtNumber(3.1), "3");
  });

  test("renders missing values as an en dash", () => {
    assert.equal(fmtNumber(null), "–");
    assert.equal(fmtNumber(undefined), "–");
    assert.equal(fmtNumber(Number.NaN), "–");
  });

  test("never prints a negative zero", () => {
    assert.equal(fmtNumber(-0.04, 1), "0");
    assert.equal(fmtNumber(-0.4), "0");
  });
});

describe("typography", () => {
  test("negative numbers use a real minus sign and units never start a line", () => {
    assert.equal(fmtNumber(-1.5, 1), "\u22121,5");
    assert.equal(fmtNumber(-0.04, 1), "0");
    assert.equal(fmtPercent(-0.05), "\u22125\u00a0%");
    assert.match(fmtPercent(0.873), /\u00a0%$/);
    assert.match(fmtBytes(1536), /\u00a0Ko$/);
  });
});

describe("fmtPercent / fmtSigned", () => {
  test("percent takes a share between 0 and 1", () => {
    assert.equal(plain(fmtPercent(0.873)), "87 %");
    assert.equal(plain(fmtPercent(0.873, 1)), "87,3 %");
    assert.equal(fmtPercent(null), "–");
  });

  test("signed values use a true minus sign and ± for zero", () => {
    assert.equal(fmtSigned(2.34), "+2,3");
    assert.equal(fmtSigned(-2.34, 1, " pt"), "−2,3 pt");
    assert.equal(fmtSigned(0), "±0");
  });
});

describe("fmtBytes", () => {
  test("uses French binary units", () => {
    assert.equal(plain(fmtBytes(512)), "512 o");
    assert.equal(plain(fmtBytes(1536)), "1,5 Ko");
    assert.equal(plain(fmtBytes(5 * 1024 ** 3)), "5 Go");
    assert.equal(plain(fmtBytes(3 * 1024 ** 4)), "3 072 Go"); // pas d'unité au-delà du Go
    assert.equal(fmtBytes(null), "–");
  });
});

describe("fmtEuroLitre", () => {
  test("pump prices always carry three decimals (tenth of a cent)", () => {
    assert.equal(fmtEuroLitre(1.92), "1,920\u00a0€");
    assert.equal(fmtEuroLitre(1.999), "1,999\u00a0€");
    assert.equal(fmtEuroLitre(0.78), "0,780\u00a0€");
    assert.equal(fmtEuroLitre(0.32), "0,320\u00a0€");
    assert.equal(fmtEuroLitre(2), "2,000\u00a0€");
  });

  test("rounds to the tenth of a cent", () => {
    assert.equal(fmtEuroLitre(0.5878), "0,588\u00a0€");
    assert.equal(fmtEuroLitre(0.33316), "0,333\u00a0€");
  });

  test("unit is optional and bound to the figure by a no-break space", () => {
    assert.equal(fmtEuroLitre(0.5878, "€/L"), "0,588\u00a0€/L");
    assert.equal(fmtEuroLitre(1.92, null), "1,920");
  });

  test("missing values and negative zero", () => {
    assert.equal(fmtEuroLitre(null), "–");
    assert.equal(fmtEuroLitre(undefined), "–");
    assert.equal(fmtEuroLitre(Number.NaN), "–");
    assert.equal(fmtEuroLitre(-0.0001), "0,000\u00a0€");
  });
});

describe("dates are shown in Lyon time, whatever the server time zone", () => {
  // 14:05 UTC le 15 janvier (UTC+1) et le 15 juillet (UTC+2)
  const winter = new Date("2026-01-15T14:05:00Z");
  const summer = "2026-07-15T14:05:00Z";

  test("fmtTime follows daylight saving time", () => {
    assert.equal(fmtTime(winter), "15:05");
    assert.equal(fmtTime(summer), "16:05");
    assert.equal(fmtTime(null), "–");
  });

  test("fmtDate and fmtDateTime", () => {
    assert.equal(plain(fmtDate(winter)), "15 janv.");
    assert.equal(plain(fmtDateTime(summer)), "15 juil., 16:05");
    assert.equal(fmtDateTime(undefined), "–");
  });

  test("a UTC evening can already be the next day in Lyon", () => {
    assert.equal(plain(fmtDate("2026-03-14T23:30:00Z")), "15 mars");
  });
});

describe("fmtAgo", () => {
  const now = Date.parse("2026-12-08T20:00:00Z");
  const ago = (seconds: number) => new Date(now - seconds * 1000);

  test("steps from seconds to days", () => {
    assert.equal(fmtAgo(ago(30), now), "à l'instant");
    assert.equal(fmtAgo(ago(3 * 60), now), "il y a 3 min");
    assert.equal(fmtAgo(ago(5 * 3600), now), "il y a 5 h");
    assert.equal(fmtAgo(ago(3 * 86400), now), "il y a 3 j");
  });

  test("clamps future timestamps (clock skew) and handles missing values", () => {
    assert.equal(fmtAgo(ago(-120), now), "à l'instant");
    assert.equal(fmtAgo(null, now), "jamais");
  });
});

describe("formatter", () => {
  test("named formats used by client charts", () => {
    assert.equal(formatter("celsius")(12.34), "12,3 °C");
    assert.equal(plain(formatter("percent")(0.5)), "50 %");
    assert.equal(formatter("pts")(-1.5), "−1,5 pt");
    assert.equal(formatter("hourOfDay")(7), "7 h");
    assert.equal(formatter("minutes")(1.25), "1,3 min");
  });

  test("GTFS service hours past midnight belong to the night", () => {
    const serviceHour = formatter("serviceHour");
    assert.equal(serviceHour(23), "23 h");
    assert.equal(serviceHour(25), "1 h (nuit)");
  });
});

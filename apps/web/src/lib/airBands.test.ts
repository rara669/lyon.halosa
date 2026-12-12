import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { AQI_BANDS, aqiBandIndex, dailyAirColours } from "./airBands.ts";

describe("aqiBandIndex", () => {
  test("uses the same inclusive upper bounds as the dbt aqi_label macro", () => {
    const cases: [number, string][] = [
      [0, "bon"],
      [20, "bon"],
      [20.1, "moyen"],
      [40, "moyen"],
      [41, "dégradé"],
      [60, "dégradé"],
      [61, "mauvais"],
      [80, "mauvais"],
      [81, "très mauvais"],
      [100, "très mauvais"],
      [101, "extrêmement mauvais"],
      [450, "extrêmement mauvais"],
    ];
    for (const [aqi, key] of cases) assert.equal(AQI_BANDS[aqiBandIndex(aqi)].key, key, `aqi ${aqi}`);
  });
});

describe("dailyAirColours", () => {
  test("groups hours by Lyon calendar day and colours the day by its worst hour", () => {
    const days = dailyAirColours([
      // 11 déc. 23:30 UTC = 12 déc. 00:30 à Lyon (UTC+1 en hiver)
      { observed_at: "2026-12-11T23:30:00Z", european_aqi: 18 },
      { observed_at: "2026-12-12T08:00:00Z", european_aqi: 55 },
      { observed_at: "2026-12-12T14:00:00Z", european_aqi: 30 },
      { observed_at: "2026-12-11T12:00:00Z", european_aqi: 12 },
    ]);
    assert.deepEqual(
      days.map((d) => [d.day, d.max, d.hours, AQI_BANDS[d.band].key]),
      [
        ["2026-12-11", 12, 1, "bon"],
        ["2026-12-12", 55, 3, "dégradé"],
      ],
    );
    assert.equal(days[1].label, "samedi 12 décembre");
    assert.equal(Math.round(days[1].mean), 34);
  });

  test("ignores missing readings and returns nothing for an empty history", () => {
    assert.deepEqual(dailyAirColours([]), []);
    assert.deepEqual(dailyAirColours([{ observed_at: "2026-12-12T08:00:00Z", european_aqi: null }]), []);
  });
});

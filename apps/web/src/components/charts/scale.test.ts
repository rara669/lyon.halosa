import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { countPlotted, extent, linear, niceTicks, signedLabel, spreadIndices, toNumber } from "./scale.ts";

describe("niceTicks", () => {
  test("uses round 1-2-5 steps covering the domain", () => {
    assert.deepEqual(niceTicks(0, 100), [0, 20, 40, 60, 80, 100]);
    assert.deepEqual(niceTicks(-3, 7), [-4, -2, 0, 2, 4, 6, 8]);
    assert.deepEqual(niceTicks(0.1, 0.9, 4), [0, 0.2, 0.4, 0.6, 0.8, 1]);
  });

  test("a flat series still gets an axis", () => {
    assert.deepEqual(niceTicks(5, 5), [4, 4.5, 5, 5.5, 6]);
  });

  test("non-finite bounds fall back to [0, 1]", () => {
    assert.deepEqual(niceTicks(Number.NaN, 3), [0, 1]);
    assert.deepEqual(niceTicks(0, Infinity), [0, 1]);
  });
});

describe("linear / extent", () => {
  test("maps a domain onto a range, including inverted SVG y axes", () => {
    const y = linear([0, 10], [200, 0]);
    assert.equal(y(0), 200);
    assert.equal(y(5), 100);
    assert.equal(linear([3, 3], [0, 100])(3), 0); // domaine nul : pas de division par zéro
  });

  test("extent", () => {
    assert.deepEqual(extent([3, -1, 8]), [-1, 8]);
    assert.deepEqual(extent([]), [0, 1]);
  });
});

describe("spreadIndices", () => {
  test("keeps first and last labels", () => {
    assert.deepEqual(spreadIndices(3, 5), [0, 1, 2]);
    assert.deepEqual(spreadIndices(24, 4), [0, 8, 15, 23]);
    assert.deepEqual(spreadIndices(0, 4), []);
  });
});

describe("toNumber", () => {
  test("dates become epoch milliseconds", () => {
    const iso = "2026-12-08T18:00:00Z";
    assert.equal(toNumber(new Date(iso)), Date.parse(iso));
    assert.equal(toNumber(iso), Date.parse(iso));
  });

  test("numeric strings stay numbers (Date.parse would read '12' as a 2001 date)", () => {
    assert.equal(toNumber("12"), 12);
    assert.equal(toNumber("3.5"), 3.5);
  });

  test("anything unusable is null", () => {
    assert.equal(toNumber(null), null);
    assert.equal(toNumber(undefined), null);
    assert.equal(toNumber(""), null);
    assert.equal(toNumber("n/a"), null);
    assert.equal(toNumber(Number.NaN), null);
    assert.equal(toNumber({}), null);
  });
});

describe("countPlotted", () => {
  test("counts x values with at least one series value", () => {
    const data = [
      { h: 7, sec: 0.4, pluie: null },
      { h: 8, sec: null, pluie: 0.5 },
      { h: 9, sec: null, pluie: null },
      { h: null, sec: 0.3, pluie: 0.3 },
    ];
    assert.equal(countPlotted(data, "h", ["sec", "pluie"]), 2);
  });

  test("a single hour of data is one point: not enough for a line", () => {
    // le cas de « Journée type » sur /analyses : une seule graduation « 17 h », aucune courbe
    assert.equal(countPlotted([{ hour_of_day: 17, sec: 0.34 }], "hour_of_day", ["sec", "pluie"]), 1);
    assert.equal(countPlotted([], "hour_of_day", ["sec"]), 0);
  });
});

describe("signedLabel", () => {
  test("always shows a sign, with a true minus", () => {
    assert.equal(signedLabel(2.9, "2,9"), "+2,9");
    assert.equal(signedLabel(-8.9, "-8,9"), "−8,9");
    assert.equal(signedLabel(0, "0"), "0");
    assert.equal(signedLabel(1.5, "+1,5 pt"), "+1,5 pt");
  });
});

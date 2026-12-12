import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { pointAt, prepareTrace, trainPosition } from "./railTrains.ts";
import type { RailTrain } from "./queries";

// Tracé en L : 3 unités vers l'est puis 1 vers le nord (longueur 4), en [lon, lat].
const trace = prepareTrace({
  trace_code: "A-1",
  line_code: "A",
  coordinates: [
    [0, 0],
    [3, 0],
    [3, 1],
  ],
});

const near = (actual: [number, number], expected: [number, number]) => {
  assert.ok(
    Math.abs(actual[0] - expected[0]) < 1e-9 && Math.abs(actual[1] - expected[1]) < 1e-9,
    `${actual} ≠ ${expected}`,
  );
};

describe("prepareTrace", () => {
  test("measures the cumulative planar length", () => {
    assert.deepEqual(trace.cumulative, [0, 3, 4]);
    assert.equal(trace.total, 4);
  });
});

describe("pointAt", () => {
  test("returns [lat, lon] at a fraction of the length", () => {
    near(pointAt(trace, 0), [0, 0]);
    near(pointAt(trace, 0.5), [0, 2]);
    near(pointAt(trace, 0.75), [0, 3]); // le coude
    near(pointAt(trace, 0.875), [0.5, 3]);
    near(pointAt(trace, 1), [1, 3]);
  });

  test("clamps fractions outside 0..1", () => {
    near(pointAt(trace, -0.2), [0, 0]);
    near(pointAt(trace, 1.4), [1, 3]);
  });

  test("survives a degenerate trace (repeated point)", () => {
    const flat = prepareTrace({
      trace_code: "F",
      line_code: "F1",
      coordinates: [
        [4.8, 45.7],
        [4.8, 45.7],
      ],
    });
    near(pointAt(flat, 0.5), [45.7, 4.8]);
  });
});

describe("trainPosition", () => {
  const DAY = 1_765_148_400; // minuit local d'un jour de service, en secondes Unix
  const train: RailTrain = {
    trip_id: "t1",
    line_code: "A",
    mode_label: "Métro",
    color_hex: "#e2007a",
    headsign: "Vaulx-en-Velin La Soie",
    trace_code: "A-1",
    service_day_epoch: DAY,
    // 08:00 départ, 08:02 à mi-parcours, 08:04 terminus
    schedule: [
      [8 * 3600, 0, "Perrache"],
      [8 * 3600 + 120, 0.5, "Bellecour"],
      [8 * 3600 + 240, 1, "La Soie"],
    ],
  };
  const at = (secondsOfDay: number) => (DAY + secondsOfDay) * 1000;

  test("is null before departure, after arrival, or without a trace", () => {
    assert.equal(trainPosition(train, trace, at(8 * 3600 - 1)), null);
    assert.equal(trainPosition(train, trace, at(8 * 3600 + 241)), null);
    assert.equal(trainPosition(train, undefined, at(8 * 3600 + 60)), null);
    assert.equal(trainPosition({ ...train, schedule: [train.schedule[0]] }, trace, at(8 * 3600)), null);
  });

  test("interpolates between scheduled stops", () => {
    const p = trainPosition(train, trace, at(8 * 3600 + 60));
    assert.ok(p);
    near(p.latLng, [0, 1]); // fraction 0,25 → 1 unité sur 4
    assert.equal(p.nextStop, "Bellecour");
    assert.equal(p.atStop, false);
  });

  test("is at a stop within 20 s of a scheduled time", () => {
    const p = trainPosition(train, trace, at(8 * 3600 + 130));
    assert.ok(p);
    assert.equal(p.nextStop, "La Soie");
    assert.equal(p.atStop, true);
  });

  test("reaches the terminus exactly at the last scheduled time", () => {
    const p = trainPosition(train, trace, at(8 * 3600 + 240));
    assert.ok(p);
    near(p.latLng, [1, 3]);
    assert.equal(p.nextStop, "La Soie");
  });
});

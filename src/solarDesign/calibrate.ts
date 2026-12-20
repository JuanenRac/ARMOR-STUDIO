/**
 * Calibration of the estimate of the Solar Designer: how much of the production the estimate expects the installation really gives, from what the energy accounting recorded of the
 * inverters or from a figure typed by a person. The result is the `calibration` assumption, in percent. Pure functions.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { EnergyBucket } from "../api/contract/armor-rest";
import { arrayPeakW, type Design } from "./model";
import { ASSUMPTIONS, assumptionsOf, sourceOf, type SiteSun } from "./simulate";

/** Fewer recorded days than this say nothing about an installation. */
export const MIN_DAYS = 7;
/** A day counts when the readings covered at least this much of it. */
export const MIN_COVERAGE_PCT = 80;

export type CalibrationFailure = "no_pv" | "no_record" | "few" | "far";
export type Calibration = { ok: true; percent: number; days: number } | { ok: false; reason: CalibrationFailure };

const peakOf = (design: Design): number => design.elements.filter(element => element.kind === "pv-array").reduce((total, element) => total + arrayPeakW(element), 0);

function percentOf(measuredWh: number, expectedWh: number, days: number): Calibration {
  const percent = Math.round((measuredWh / expectedWh) * 100), limits = ASSUMPTIONS.calibration;
  // far outside the limits the drawing is not the installation that was measured: nothing is changed
  return percent >= limits.min && percent <= limits.max ? { ok: true, percent, days } : { ok: false, reason: "far" };
}

/** From a typed figure: the energy the installation gives on an average day. */
export function calibrationFromTyped(design: Design, dayKwh: number, site?: SiteSun): Calibration {
  const assumptions = assumptionsOf(design, site);
  const expectedWh = peakOf(design) * assumptions.sun_hours * (assumptions.pv_efficiency / 100);
  if (!(expectedWh > 0)) return { ok: false, reason: "no_pv" };
  if (!(dayKwh > 0)) return { ok: false, reason: "no_record" };
  return percentOf(dayKwh * 1000, expectedWh, 0);
}

/** From the daily periods of the energy accounting of the inverters: only days well covered by readings count, each against the sun of its month where it is known. */
export function calibrationFromRecord(design: Design, buckets: readonly EnergyBucket[], site?: SiteSun): Calibration {
  const assumptions = assumptionsOf(design, site), perHourWh = peakOf(design) * (assumptions.pv_efficiency / 100);
  const monthly = site && sourceOf(design, "sun_hours", site) === "site" ? site.months : undefined;
  if (!(perHourWh > 0) || !(assumptions.sun_hours > 0)) return { ok: false, reason: "no_pv" };
  let measuredWh = 0, expectedWh = 0, days = 0;
  for (const bucket of buckets) {
    const made = bucket.values.pv_wh, start = new Date(bucket.start);
    if (typeof made !== "number" || !Number.isFinite(made) || made < 0 || bucket.coverage_pct < MIN_COVERAGE_PCT || bucket.sources < bucket.sources_expected || Number.isNaN(start.getTime())) continue;
    measuredWh += made;
    expectedWh += perHourWh * (monthly ? monthly[start.getMonth()] : assumptions.sun_hours);
    days += 1;
  }
  if (!days || !(measuredWh > 0)) return { ok: false, reason: "no_record" };
  if (days < MIN_DAYS) return { ok: false, reason: "few" };
  return percentOf(measuredWh, expectedWh, days);
}

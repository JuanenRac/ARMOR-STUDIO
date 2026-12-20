// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from "vitest";
import { EMPTY_DESIGN, type Design, type PropValue } from "./model";
import { addElement, setProp } from "./ops";
import { ASSUMPTION_KEYS, ASSUMPTIONS, assumptionsOf, estimate, resetAssumptions, setAssumption } from "./simulate";
import { buildSolarDoc, parseSolarDoc } from "./sync";

function drawing(...items: Array<[string, Record<string, PropValue>]>): Design {
  return items.reduce((design, [kind, props], index) => {
    const added = addElement(design, kind, index * 200, 0)!;
    return Object.entries(props).reduce((next, [key, value]) => setProp(next, added.id, key, value), added.design);
  }, EMPTY_DESIGN);
}
/** Round figures: 5.12 kWh of LiFePO4, 4 kWp, one load of 500 W for 8 h, a 5 kW inverter. */
const house = () => drawing(
  ["battery-rack", { nominal_v: 51.2, capacity_ah: 50, parallel: 2 }],
  ["pv-array", { module_wp: 400, series: 10 }],
  ["load-ac", { power_w: 500, hours_day: 8 }],
  ["inverter-hybrid", { rated_w: 5000 }],
);
const simple = (design: Design) => ["sun_hours:4", "sun_hours_low:1", "pv_efficiency:75", "charge_efficiency:100", "inverter_efficiency:100", "simultaneity:100", "autonomy_days:1"]
  .reduce((next, item) => setAssumption(next, item.split(":")[0] as never, Number(item.split(":")[1])), design);

describe("the assumptions of the estimate", () => {
  it("ship inside their own limits and are changed, kept inside them and given back", () => {
    for (const key of ASSUMPTION_KEYS) { const def = ASSUMPTIONS[key]; expect(def.value, key).toBeGreaterThanOrEqual(def.min); expect(def.value).toBeLessThanOrEqual(def.max); }
    expect(assumptionsOf(EMPTY_DESIGN).dod_lead).toBe(50);
    const changed = setAssumption(EMPTY_DESIGN, "sun_hours", 99);
    expect(assumptionsOf(changed).sun_hours).toBe(12);
    expect(setAssumption(changed, "sun_hours", undefined)).toEqual(EMPTY_DESIGN);
    expect(setAssumption(changed, "dod_nmc", 70).assumptions).toEqual({ sun_hours: 12, dod_nmc: 70 });
    expect(resetAssumptions(changed)).toEqual(EMPTY_DESIGN);
    expect(parseSolarDoc(buildSolarDoc(changed))!.assumptions).toEqual({ sun_hours: 12 });
    expect(assumptionsOf({ ...EMPTY_DESIGN, assumptions: { sun_hours: Number.NaN } }).sun_hours).toBe(ASSUMPTIONS.sun_hours.value);
  });
});

describe("the estimate of a solar drawing", () => {
  it("adds up the bank in series and parallel and takes the usable part by the type of cell", () => {
    const design = drawing(
      ["battery-rack", { nominal_v: 51.2, capacity_ah: 100, parallel: 2 }],
      ["battery-lead", { nominal_v: 12, capacity_ah: 100, series: 4 }],
      ["battery-bms", { nominal_v: 48, capacity_ah: 100, chemistry: "other" }],
      ["battery-bms", { nominal_v: 48, capacity_ah: 100, chemistry: "nmc" }],
    );
    const result = estimate(design);
    expect(result.banks.map(item => [item.chemistry, item.volts, item.ah])).toEqual([["lifepo4", 51.2, 200], ["lead", 48, 100], ["lead", 48, 100], ["nmc", 48, 100]]);
    expect(result.banks[0].usableWh).toBeCloseTo(10240 * 0.8);
    expect(result.banks[1].usableWh).toBeCloseTo(2400);
    expect(result.bank.nominalWh).toBeCloseTo(10240 + 3 * 4800);
    expect(result.bank.volts).toBe(51.2);
    expect(result.bank.ah).toBe(500);
    expect(estimate(drawing(["battery-rack", { capacity_ah: 100 }], ["battery-rack", { nominal_v: 24, capacity_ah: 100 }])).findings.map(item => item.code)).toContain("mixed_voltage");
  });

  it("works out consumption, production, balance, autonomy and what it would take", () => {
    const result = estimate(simple(house()));
    expect(result.bank.nominalWh).toBeCloseTo(5120);
    expect(result.bank.usableWh).toBeCloseTo(4096);
    expect(result.load).toMatchObject({ acDayWh: 4000, dcDayWh: 0, fromBatteryDayWh: 4000, connectedW: 500, expectedPeakW: 500, inverterW: 5000 });
    expect(result.load.peakAmps).toBeCloseTo(500 / 51.2);
    expect(result.load.cRate).toBeCloseTo(500 / 51.2 / 100);
    expect(result.pv).toEqual({ peakW: 4000, dayWh: 12000, lowDayWh: 3000 });
    expect(result.balance).toEqual({ averageWh: 8000, lowWh: -1000 });
    expect(result.autonomy.noSunDays).toBeCloseTo(1.024);
    expect(result.autonomy.lowSunDays).toBeCloseTo(4.096);
    expect(result.autonomy.coveredInLow).toBe(false);
    expect(result.autonomy.rechargeDays).toBeCloseTo(0.512);
    expect(result.needed.bankWh).toBeCloseTo(5000);
    expect(result.needed.pvAverageW).toBeCloseTo(4000 / 3);
    expect(result.needed.pvLowW).toBeCloseTo(4000 / 0.75);
    expect(result.findings.map(item => item.code)).toEqual(["deficit_low"]);
  });

  it("counts the losses of the inverter and of charging, and the loads that run at once", () => {
    const result = estimate(setAssumption(setAssumption(setAssumption(house(), "inverter_efficiency", 80), "charge_efficiency", 50), "simultaneity", 50));
    expect(result.load.fromBatteryDayWh).toBeCloseTo(5000);
    expect(result.load.expectedPeakW).toBe(250);
    expect(result.balance.averageWh).toBeCloseTo(4000 * 4.5 * 0.75 - 10000);
  });

  it("warns of what falls short", () => {
    const short = drawing(["battery-lead", { nominal_v: 12, capacity_ah: 50 }], ["pv-array", { module_wp: 100 }], ["load-ac", { power_w: 3000, hours_day: 4 }], ["inverter-offgrid", { rated_w: 1000 }]);
    expect(estimate(short).findings.map(item => item.code)).toEqual(["peak_over_inverter", "c_rate_high", "autonomy_short", "deficit_average"]);
    const big = drawing(["pv-array", { module_wp: 500, series: 20 }], ["load-dc", { power_w: 10, hours_day: 24 }]);
    const covered = estimate(big);
    expect(covered.autonomy).toMatchObject({ coveredInLow: true, lowSunDays: null, noSunDays: null, rechargeDays: null });
    expect(covered.findings.map(item => item.code)).toEqual(["no_bank"]);
  });

  it("says what is missing instead of inventing a figure", () => {
    const empty = estimate(EMPTY_DESIGN);
    expect(empty.findings.map(item => item.code)).toEqual(["no_load", "no_bank", "no_pv"]);
    expect(empty.autonomy).toEqual({ noSunDays: null, lowSunDays: null, coveredInLow: false, rechargeDays: null });
    expect(empty.bank).toEqual({ nominalWh: 0, usableWh: 0, volts: null, ah: null });
    expect(empty.load.cRate).toBeNull();
    const dark = estimate(setAssumption(setAssumption(house(), "sun_hours", 0), "sun_hours_low", 0));
    expect(dark.needed.pvAverageW).toBeNull();
    expect(dark.needed.pvLowW).toBeNull();
  });
});

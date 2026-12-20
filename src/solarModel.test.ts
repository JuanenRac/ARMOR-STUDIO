// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from "vitest";
import {
  abnormalCells, compositionWarnings, repeatedEvents, areaOf, capacityPercent, healthTone, modelName, cellFill, cellStats, cellTone, deltaMv, formatReach, counterLines, flowSeconds, flowsOf, formatEnergy, formatPower, humanize, levelTone, nearestSample, niceScale, pathOf, seriesPoints, spreadTone, timeTicks,
  type SolarInverterReading, type SolarSample, refusedBatteries,
} from "./solarModel";

const inverter = (patch: Partial<SolarInverterReading> = {}): SolarInverterReading => ({
  kind: "inverter", node_id: "solar-1", device: "axpert-1", timestamp_ms: 1, mode: "line", grid_v: 232, grid_hz: 50, out_v: 230, out_hz: 50, out_va: 1600, out_w: 1200, load_percent: 24,
  battery_v: 52, battery_a: 10, battery_percent: 80, pv_v: 120, pv_a: 5, pv_w: 600, heatsink_c: 40, ac_charging: false, pv_charging: true, load_on: true, warnings: [], ...patch,
});

describe("the cells of a module", () => {
  const cells = [3.324, 3.325, 3.323, 3.33, 3.329, 3.326, 3.327, 3.325, 3.324, 3.348, 3.326, 3.325, 3.324, 3.327, 3.326];
  it("finds the extremes, the mean and the spread in millivolts", () => {
    const stats = cellStats(cells)!;
    expect([stats.min, stats.max, stats.minIndex, stats.maxIndex, stats.spreadMv]).toEqual([3.323, 3.348, 2, 9, 25]);
    expect(stats.mean).toBeCloseTo(3.3272, 3);
    expect(cellStats([])).toBeNull();
    expect(cellStats(undefined)).toBeNull();
  });
  it("says how a cell looks next to the mean, and a module by its spread", () => {
    expect([cellTone(3.33, 3.327), cellTone(3.37, 3.327), cellTone(3.45, 3.327)]).toEqual(["ok", "warn", "bad"]);
    expect([spreadTone(10), spreadTone(50), spreadTone(120)]).toEqual(["ok", "warn", "bad"]);
  });
  it("puts a cell voltage on a bar between empty and full", () => {
    expect([cellFill(2.8), cellFill(3.65), cellFill(3.2), cellFill(2), cellFill(4)]).toEqual([0, 1, expect.closeTo(0.4706, 3), 0, 1]);
  });
});

describe("the flows of an inverter", () => {
  it("moves the panels, the load and a charging battery, and the grid only for what is missing", () => {
    const flows = flowsOf(inverter());
    expect([flows.pvToInverter, flows.inverterToLoad, flows.inverterToBattery, flows.batteryToInverter]).toEqual([true, true, true, false]);
    expect(flows.batteryW).toBe(520);
    expect(flows.gridW).toBe(1120);                                  // 1200 W of load and 520 W into the battery, minus 600 W of sun
    expect(flows.gridToInverter).toBe(true);
  });
  it("uses no grid when the sun and the battery are enough, or when there is none", () => {
    expect(flowsOf(inverter({ pv_w: 3000, battery_a: -5, battery_v: 52 })).gridToInverter).toBe(false);
    const island = flowsOf(inverter({ grid_v: 0, mode: "battery", battery_a: -20, pv_w: 0 }));
    expect([island.gridPresent, island.gridToInverter, island.batteryToInverter, island.inverterToBattery]).toEqual([false, false, true, false]);
    expect(island.batteryW).toBe(-1040);
  });
  it("shows the grid charging the battery", () => {
    expect(flowsOf(inverter({ pv_w: 0, out_w: 0, ac_charging: true })).gridToInverter).toBe(true);
    expect(flowsOf(inverter({ pv_w: 0, out_w: 0, battery_a: 0 })).inverterToBattery).toBe(false);
  });
  it("runs the dashes faster for more power", () => {
    expect(flowSeconds(0)).toBe(4);
    expect(flowSeconds(1200)).toBe(3);
    expect(flowSeconds(100000)).toBe(0.7);
  });
});

describe("words for numbers", () => {
  it("writes watts and kilowatts, energy, warning names and charge levels", () => {
    expect([formatPower(850), formatPower(1240), formatPower(-12500), formatPower(0)]).toEqual(["850 W", "1.24 kW", "-12.5 kW", "0 W"]);
    expect([formatEnergy(6.243), formatEnergy(14.6), formatEnergy(120)]).toEqual(["6.24 kWh", "14.6 kWh", "120 kWh"]);
    expect(humanize("battery_under_shutdown")).toBe("Battery under shutdown");
    expect([levelTone(90), levelTone(30), levelTone(5)]).toEqual(["ok", "warn", "bad"]);
    expect([capacityPercent(65, 74), capacityPercent(80, 74), capacityPercent(undefined, 74), capacityPercent(5, 0)]).toEqual([88, 100, null, null]);
  });
});

describe("history charts", () => {
  const samples: SolarSample[] = [0, 1, 2, 3, 4].map(i => ({ t: 1_000 + i * 60_000, pv_w: i * 100, mode: "line" }));
  it("chooses a pleasant axis", () => {
    expect(niceScale([0, 850])).toEqual({ low: 0, high: 1000, step: 200 });
    expect(niceScale([50, 52])).toMatchObject({ low: 50, high: 52 });
    expect(niceScale([])).toEqual({ low: 0, high: 1, step: 0.25 });
    expect(niceScale([5, 5]).high).toBeGreaterThan(5);
  });
  it("maps samples into a box, oldest at the left, the highest value at the top", () => {
    const points = seriesPoints(samples, "pv_w", 1_000, 241_000, { low: 0, high: 400 }, 240, 100);
    expect(points).toHaveLength(5);
    expect(points[0]).toEqual({ x: 0, y: 100 });
    expect(points[4]).toEqual({ x: 240, y: 0 });
    expect(seriesPoints(samples, "mode", 0, 1e9, { low: 0, high: 1 }, 10, 10)).toEqual([]);          // text is not a number
    expect(seriesPoints(samples, "pv_w", 121_000, 241_000, { low: 0, high: 400 }, 240, 100)).toHaveLength(3);   // only the window
  });
  it("draws paths and areas", () => {
    const points = [{ x: 0, y: 10 }, { x: 5, y: 4 }];
    expect(pathOf(points)).toBe("M0.0 10.0 L5.0 4.0");
    expect(areaOf(points, 20)).toBe("M0.0 10.0 L5.0 4.0 L5.0 20 L0.0 20 Z");
    expect(areaOf([], 20)).toBe("");
  });
  it("finds the sample nearest to a time and the clock ticks of a window", () => {
    expect(nearestSample(samples, 130_000)?.pv_w).toBe(200);
    expect(nearestSample([], 5)).toBeUndefined();
    const hour = 3_600_000;
    expect(timeTicks(0, hour)).toEqual([0, 600_000, 1_200_000, 1_800_000, 2_400_000, 3_000_000, 3_600_000]);
    expect(timeTicks(hour * 0.5, hour * 6.5)).toEqual([1, 2, 3, 4, 5, 6].map(h => h * hour));
    // longer windows: a day, a week, a month still have a handful of ticks, never dozens
    for (const days of [1, 3, 7, 30]) {
      const ticks = timeTicks(0, days * 24 * hour);
      expect(ticks.length, `${days} d`).toBeGreaterThan(2);
      expect(ticks.length, `${days} d`).toBeLessThanOrEqual(13);
    }
    expect(timeTicks(0, hour * 24)).toHaveLength(7);
  });
});

describe("the names of the models", () => {
  it("uses the server's name, then the built-in one, then reads an ANT-BMS combination", () => {
    const catalog = { inverter_models: [], battery_models: [], connections: [], labels: { "axpert-king": "Voltronic Axpert King" } };
    expect(modelName("axpert-king", catalog)).toBe("Voltronic Axpert King");
    expect(modelName("pylontech-us3000")).toBe("Pylontech US3000");
    expect(modelName("ant-bms-24s-200a")).toBe("ANT-BMS 24S · 200 A");
    expect([modelName("other"), modelName("nothing-known"), modelName("ant-bms-16s")]).toEqual([undefined, undefined, undefined]);
  });
});

describe("battery health", () => {
  it("is fine from 80, a warning from 60 and bad below", () => {
    expect([healthTone(100), healthTone(80), healthTone(79), healthTone(60), healthTone(59), healthTone(0)]).toEqual(["ok", "ok", "warn", "warn", "bad", "bad"]);
  });
});

describe("the cell extremes of the day", () => {
  it("writes a reach as voltage, cell number and time, and the gap in whole millivolts", () => {
    const at = new Date(2026, 0, 5, 14, 2).getTime();
    expect(formatReach({ v: 3.3121, cell: 5, at }, "cell", "en-GB")).toBe("3.312 V (cell 5, 14:02)");
    expect(deltaMv(0.0604)).toBe(60);
    expect(deltaMv(0)).toBe(0);
  });
});

describe("the life counters of a module", () => {
  it("are written with the console's names, the protection ones first and flagged when above zero", () => {
    const lines = counterLines({ data_items: 2411, bat_ov_times: 755, coc_times: 0, ht_half_c_cnt: 0, dsg_cap: 5 });
    expect(lines.map(line => line.label)).toEqual(["Bat OV Times", "COC Times", "Data Items", "Dsg Cap", "HT Half C Cnt"]);
    expect(lines[0]).toMatchObject({ severe: true, raised: true, value: 755 });
    expect(lines[1]).toMatchObject({ severe: true, raised: false });
    expect(lines[2]).toMatchObject({ severe: false, raised: false });
    expect(counterLines(undefined)).toEqual([]);
  });
});

describe("the models a group mixes", () => {
  const module = (n: number, model?: string) => ({ n, present: true, ...(model ? { model } : {}) });
  it("warns when a group's master is older than a slave, as the manuals say", () => {
    expect(compositionWarnings([module(1, "US2000"), module(2, "US3000C")])).toEqual([{ code: "solarCompMaster", modules: [2] }]);
    expect(compositionWarnings([module(1, "US3000C"), module(2, "US2000")])).toEqual([]);
    expect(compositionWarnings([module(1, "US3000C"), module(2, "US3000C"), module(3, "US5000")])).toEqual([]);
  });
  it("warns about an older model from the 9th module on", () => {
    const eight = Array.from({ length: 8 }, (_, i) => module(i + 1, "US3000C"));
    expect(compositionWarnings([...eight, module(9, "US2000")])).toEqual([{ code: "solarCompBeyond8", modules: [9] }]);
    expect(compositionWarnings([...eight, module(9, "US2000C")])).toEqual([]);
    expect(compositionWarnings([module(1, "US2000"), module(8, "US2000")])).toEqual([]);
  });
  it("warns about a 24 V model next to 48 V ones, and judges nothing it does not know", () => {
    expect(compositionWarnings([module(1, "UP2500"), module(2, "US3000C")]).map(item => item.code)).toContain("solarCompVoltage");
    expect(compositionWarnings([module(1, "UP2500"), module(2, "UP2500")])).toEqual([]);
    expect(compositionWarnings([module(1), module(2, "Fidus")])).toEqual([]);
    expect(compositionWarnings([{ n: 1, present: false, model: "US2000" }, module(2, "US3000C")])).toEqual([]);
  });
});

describe("the health of the cells and the event log", () => {
  it("counts the abnormal cells from 1, as a person does", () => {
    expect(abnormalCells({ soh_abnormal: [6] })).toEqual([7]);
    expect(abnormalCells({})).toEqual([]);
  });
  it("counts the mnemonics that repeat in the log, as printed", () => {
    const entry = (power: string, battery: string, index: number) => ({ n: 1, seen_at: index, event: { index, time: "t", power_events: power, battery_events: battery } });
    expect(repeatedEvents([entry("0x2 PHV", "0x4 BVNOR", 3), entry("0x2 PHV", "0x0", 2), entry("0x0", "0x4 BVNOR", 1)])).toEqual([{ word: "BVNOR", count: 2 }, { word: "PHV", count: 2 }]);
    expect(repeatedEvents([])).toEqual([]);
  });
});

describe("the battery messages the server refuses", () => {
  const topic = (patch: Record<string, unknown> = {}) => ({ topic: "armor/solar/solar-1/bank-6/state", accepted: 0, rejected: 3, ignored_fields: [], last_ok_at: null, last_error: "invalid balancing", last_error_at: "2026-01-01T10:00:00.000Z", last_payload: '{"kind":"battery","node_id":"solar-1"', ...patch });

  it("names the node, the equipment and the reason", () => {
    expect(refusedBatteries([topic()])).toEqual([{ name: "solar-1 / bank-6", error: "invalid balancing" }]);
    expect(refusedBatteries([topic({ last_ok_at: "2026-01-01T09:00:00.000Z" })])).toHaveLength(1);
  });

  it("says nothing once a later message is taken, for an inverter, for another topic or with no list", () => {
    expect(refusedBatteries([topic({ last_ok_at: "2026-01-01T10:00:05.000Z" })])).toEqual([]);
    expect(refusedBatteries([topic({ last_payload: '{"kind":"inverter"' })])).toEqual([]);
    expect(refusedBatteries([topic({ topic: "armor/electrical/electrical-1/state" })])).toEqual([]);
    expect(refusedBatteries([topic({ last_error_at: null })])).toEqual([]);
    expect(refusedBatteries(undefined)).toEqual([]);
  });
});

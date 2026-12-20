// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { EnergyBucket, EnergyHistoryAnswer, EnergySubject } from "./api/contract/armor-rest";
import { EnergyAccounting, EnergyResult } from "./EnergyAccounting";
import { changePct, ENERGY_BARS, ENERGY_EXTRAS, ENERGY_FIELDS, ENERGY_RANGES, formatEnergyValue, layoutBars, periodLabel, stepsFor, subjectChoices } from "./energyAccountingModel";
import { ENERGY_HISTORY_PT, energyHistoryCatalogues } from "./energyHistoryText";

const bucket = (start: string, values: Record<string, number | null>, partial = false): EnergyBucket =>
  ({ start, end: start, coverage_pct: partial ? 50 : 100, sources: 1, sources_expected: partial ? 2 : 1, partial, values });

const answer: EnergyHistoryAnswer = {
  kind: "inverter", subject: "total", step: "1h", basis: { pv_wh: "integrated", grid_import_est_wh: "estimated" }, sources: ["a/b"], extras: { self_sufficiency_pct: 75 },
  from: "2030-01-01T10:00:00.000Z", to: "2030-01-01T12:00:00.000Z", coverage_pct: 75, partial: true,
  totals: { pv_wh: 1500, load_wh: 400, grid_import_est_wh: 100, pv_counter_wh: null },
  buckets: [bucket("2030-01-01T10:00:00.000Z", { pv_wh: 1000, load_wh: 400, grid_import_est_wh: 100, pv_counter_wh: null }), bucket("2030-01-01T11:00:00.000Z", { pv_wh: 500, load_wh: null }, true)],
  previous: { from: "2030-01-01T08:00:00.000Z", to: "2030-01-01T10:00:00.000Z", coverage_pct: 100, partial: false, totals: { pv_wh: 1000, load_wh: 0 }, buckets: [] },
};

describe("the energy accounting", () => {
  it("writes each figure with its unit and a dash for what nobody reported", () => {
    expect([formatEnergyValue(null, "Wh"), formatEnergyValue(undefined, "Ah"), formatEnergyValue(12, "Wh"), formatEnergyValue(1500, "Wh"), formatEnergyValue(250_000, "Wh")]).toEqual(["–", "–", "12 Wh", "1.50 kWh", "250 kWh"]);
    expect([formatEnergyValue(3900, "s"), formatEnergyValue(21.44, "C"), formatEnergyValue(0.5, "n"), formatEnergyValue(50, "V"), formatEnergyValue(12, "mV"), formatEnergyValue(80, "%")]).toEqual(["1 h 05 min", "21.4 °C", "0.50", "50.00 V", "12 mV", "80.0 %"]);
    expect([changePct(150, 100), changePct(50, 100), changePct(1, 0), changePct(null, 1)]).toEqual([50, -50, null, null]);
  });

  it("offers only steps that suit the range", () => {
    expect(stepsFor("1h")).toEqual(["1h"]);
    expect(stepsFor("24h")).toEqual(["1h", "6h", "24h"]);
    expect(stepsFor("1y")).toEqual(["6h", "24h", "7d", "month"]);
    for (const range of ENERGY_RANGES) expect(stepsFor(range.id)).toContain(range.step);
  });

  it("stacks what was given above the line and what was taken below it", () => {
    const layout = layoutBars("inverter", answer.buckets, 100, 150);
    expect(layout.zero).toBeCloseTo(110);   // 1100 given above, 400 taken below
    expect(layout.bars[0]!.segments.map(item => item.key)).toEqual(["pv_wh", "grid_import_est_wh", "load_wh"]);
    expect(layout.bars[0]!.segments[0]!.y).toBeCloseTo(10);
    expect(layout.bars[1]!.segments.map(item => item.key)).toEqual(["pv_wh"]);
    expect(layoutBars("grid", [bucket("2030-01-01T10:00:00.000Z", {})], 100, 100)).toMatchObject({ zero: 50, max: 0 });
  });

  it("lists what a menu can ask for", () => {
    const subjects: EnergySubject[] = [
      { kind: "battery", id: "solar-1/pack", name: "Pack", first_seen: "", last_seen: "" }, { kind: "inverter", id: "solar-1/inv", first_seen: "", last_seen: "" }, { kind: "grid", id: "board-1", first_seen: "", last_seen: "" },
    ];
    expect(subjectChoices("battery", subjects).map(item => item.value)).toEqual(["battery:total", "battery:solar-1/pack"]);
    expect(subjectChoices("inverter", subjects).map(item => item.value)).toEqual(["inverter:total", "inverter:solar-1/inv", "grid:total", "grid:board-1"]);
    expect(subjectChoices("battery", [])).toEqual([]);
    expect(periodLabel("2030-01-01T10:00:00.000Z", "month")).toContain("2030");
  });

  it("has a name in every language for every figure it can show", () => {
    const keys = [...Object.values(ENERGY_FIELDS).flat().map(([key]) => key), ...ENERGY_EXTRAS.map(([key]) => key), ...Object.values(ENERGY_BARS).flatMap(item => [...item.up, ...item.down]).map(([key]) => key)];
    for (const catalogue of [...Object.values(energyHistoryCatalogues), ENERGY_HISTORY_PT]) {
      for (const key of keys) expect(catalogue![`ehx_f_${key}`], key).toBeTruthy();
    }
    expect(Object.keys(ENERGY_HISTORY_PT).sort()).toEqual(Object.keys(energyHistoryCatalogues.en).sort());
  });

  it("shows the coverage, the source of each figure, the period before and the partial periods", () => {
    const html = renderToStaticMarkup(createElement(EnergyResult, { t: (key: string) => key, answer }));
    expect(html).toContain("ehx_partial");
    expect(html).toContain("ehx_basis_estimated");
    expect(html).toContain("ehx_grid_note");
    expect(html).toContain("1.50 kWh");
    expect(html).toContain("+50 %");
    expect(html).toContain("(1/2)");
    expect(html).toContain("energy-partial");
  });

  it("asks for nothing until it is opened", () => {
    const html = renderToStaticMarkup(createElement(EnergyAccounting, { t: (key: string) => key, origin: "", kind: "battery" }));
    expect(html).toContain("ehx_show");
    expect(html).not.toContain("ehx_range");
  });
});

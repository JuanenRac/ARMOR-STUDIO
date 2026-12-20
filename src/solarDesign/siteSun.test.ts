// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EnergyBucket } from "../api/contract/armor-rest";
import { text } from "../i18n";
import { mount } from "../testLive";
import { calibrationFromRecord, calibrationFromTyped } from "./calibrate";
import { EstimatePanel } from "./EstimatePanel";
import { EMPTY_DESIGN, KINDS, kindDef, type Design, type PropValue } from "./model";
import { addElement, canConnect, setBinding, setProp } from "./ops";
import { assumptionsOf, estimate, setAssumption, sourceOf, type SiteSun } from "./simulate";
import { parseRadiation, siteSunOf, weatherPlaceOf } from "./siteSun";

const server = vi.hoisted(() => ({ place: undefined as unknown, history: [] as unknown[], fails: false }));
vi.mock("../api", () => ({
  getPreferences: async () => { if (server.fails) throw new Error("no server"); return server.place === undefined ? {} : { weatherPlace: server.place }; },
  readEnergyHistory: async () => ({ buckets: server.history }),
}));

afterEach(() => { document.body.innerHTML = ""; window.localStorage.clear(); vi.unstubAllGlobals(); server.place = undefined; server.history = []; server.fails = false; });

function drawing(...items: Array<[string, Record<string, PropValue>]>): Design {
  return items.reduce((design, [kind, props], index) => {
    const added = addElement(design, kind, index * 200, 0)!;
    return Object.entries(props).reduce((next, [key, value]) => setProp(next, added.id, key, value), added.design);
  }, EMPTY_DESIGN);
}
/** 4 kWp and 500 W for 8 h, with no losses but the 75 % from the panels. */
const house = () => ["charge_efficiency:100", "inverter_efficiency:100"].reduce((next, item) => setAssumption(next, item.split(":")[0] as never, Number(item.split(":")[1])),
  drawing(["pv-array", { module_wp: 400, series: 10 }], ["load-ac", { power_w: 500, hours_day: 8 }]));
const flat = (hours: number): SiteSun => siteSunOf(new Array<number>(12).fill(hours))!;
const day = (number: number, wh: number, coverage = 100): EnergyBucket => ({ start: `2025-06-${String(number).padStart(2, "0")}T00:00:00Z`, end: "", coverage_pct: coverage, sources: 1, sources_expected: 1, partial: false, values: { pv_wh: wh } });
/** One whole year of radiation: 14.4 MJ in January and 7.2 the rest. */
function year(): unknown {
  const time: string[] = [], radiation: number[] = [];
  for (let at = Date.UTC(2025, 0, 1); at < Date.UTC(2026, 0, 1); at += 86_400_000) {
    const iso = new Date(at).toISOString().slice(0, 10);
    time.push(iso); radiation.push(iso.slice(5, 7) === "01" ? 14.4 : 7.2);
  }
  return { daily: { time, shortwave_radiation_sum: radiation } };
}

describe("a third-party touch panel", () => {
  it("is only a drawing: it is never tied to equipment or to a node, and takes data cables to equipment", () => {
    const def = kindDef("panel-third")!;
    expect(def.solar).toBeUndefined();
    expect(def.node).toBeUndefined();
    expect(KINDS.filter(item => item.kind === "panel-third")).toHaveLength(1);
    const design = drawing(["panel-third", {}], ["inverter-hybrid", {}], ["solar-node", {}]);
    expect(setBinding(design, "panel-third-01", { solar: "solar-1/axpert" }).elements[0].bind).toBeUndefined();
    expect(canConnect(design, { element: "panel-third-01", port: "com" }, { element: "inverter-hybrid-01", port: "com" })).toBeUndefined();
    expect(canConnect(design, { element: "panel-third-01", port: "com" }, { element: "solar-node-01", port: "s1" })).toBe("comm_pair");
  });
});

describe("the sun of the site", () => {
  it("turns the radiation of whole months into peak sun hours, and refuses an incomplete year", () => {
    const sun = parseRadiation(year())!;
    expect(sun.months[0]).toBeCloseTo(4);
    expect(sun.low).toBeCloseTo(2);
    expect(sun.average).toBeGreaterThan(2.1);
    expect(sun.average).toBeLessThan(2.2);
    expect(parseRadiation({ daily: { time: ["2025-01-01"], shortwave_radiation_sum: [10] } })).toBeUndefined();
    expect(parseRadiation(null)).toBeUndefined();
    expect(siteSunOf([1, 2])).toBeUndefined();
  });

  it("stands over the shipped values and under what is typed in the drawing", () => {
    expect(assumptionsOf(EMPTY_DESIGN, flat(3)).sun_hours).toBe(3);
    expect(sourceOf(EMPTY_DESIGN, "sun_hours", flat(3))).toBe("site");
    expect(sourceOf(EMPTY_DESIGN, "sun_hours")).toBe("default");
    expect(sourceOf(EMPTY_DESIGN, "price_buy", flat(3))).toBe("default");
    const typed = setAssumption(EMPTY_DESIGN, "sun_hours", 5);
    expect(assumptionsOf(typed, flat(3))).toMatchObject({ sun_hours: 5, sun_hours_low: 3 });
    expect(sourceOf(typed, "sun_hours", flat(3))).toBe("design");
  });

  it("takes the place of the account, none when it was cleared, and this browser's without a server", async () => {
    window.localStorage.setItem("armor-studio-weather-v1", JSON.stringify({ enabled: true, place: { name: "Here", latitude: 1, longitude: 2 } }));
    server.place = { name: "There", region: "", country: "", lat: 3, lon: 4 };
    expect(await weatherPlaceOf("http://a")).toMatchObject({ name: "There", latitude: 3, longitude: 4 });
    server.place = null;
    expect(await weatherPlaceOf("http://a")).toBeNull();
    server.fails = true;
    expect(await weatherPlaceOf("http://a")).toMatchObject({ name: "Here" });
  });
});

describe("the savings and the calibration of the estimate", () => {
  it("count the consumption not bought and the surplus sold", () => {
    const design = setAssumption(setAssumption(house(), "sun_hours", 4), "price_export", 0.05);
    expect(estimate(design).savings).toMatchObject({ coveredKwh: 1460, surplusKwh: 2920, monthly: false });
    expect(estimate(design).savings!.yearEur).toBeCloseTo(1460 * 0.18 + 2920 * 0.05);
    const monthly = estimate(house(), flat(1)).savings!;
    expect(monthly.monthly).toBe(true);
    expect(monthly.coveredKwh).toBeCloseTo(1095.75);
    expect(monthly.surplusKwh).toBe(0);
    expect(estimate(EMPTY_DESIGN).savings).toBeNull();
    expect(estimate(setAssumption(design, "calibration", 50)).pv.dayWh).toBeCloseTo(6000);
  });

  it("calibrates with a typed figure or with well covered recorded days", () => {
    const design = setAssumption(house(), "sun_hours", 4);
    expect(calibrationFromTyped(design, 9)).toEqual({ ok: true, percent: 75, days: 0 });
    expect(calibrationFromTyped(design, 100)).toEqual({ ok: false, reason: "far" });
    expect(calibrationFromTyped(EMPTY_DESIGN, 9)).toEqual({ ok: false, reason: "no_pv" });
    const ten = Array.from({ length: 10 }, (_, index) => day(index + 1, 9000));
    expect(calibrationFromRecord(design, [...ten, day(11, 100, 20)])).toEqual({ ok: true, percent: 75, days: 10 });
    expect(calibrationFromRecord(design, ten.slice(0, 3))).toEqual({ ok: false, reason: "few" });
    expect(calibrationFromRecord(design, [day(1, 9000, 10)])).toEqual({ ok: false, reason: "no_record" });
  });
});

describe("the Estimate tab with a server", () => {
  const settle = async () => { for (let round = 0; round < 10; round += 1) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };
  const show = async (design: Design, commit: (next: Design) => void = () => undefined) => {
    const view = await mount(createElement(EstimatePanel, { t: (key: string) => text("en", key), origin: "http://a", design, commit, pick: () => undefined }));
    await settle();
    return view;
  };

  it("says that no place is chosen and asks nothing of the Internet", async () => {
    const asked = vi.fn();
    vi.stubGlobal("fetch", asked);
    server.place = null;
    const view = await show(house());
    expect(view.host.querySelector('[data-weather="no_place"]')).not.toBeNull();
    expect(view.host.querySelector('[data-sun="sun_hours"]')!.getAttribute("data-source")).toBe("default");
    expect(asked).not.toHaveBeenCalled();
    await view.unmount();
  });

  it("takes the sun hours of the place, says so, and calibrates with the record", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => year() })));
    server.place = { name: "There", region: "", country: "", lat: 3, lon: 4 };
    server.history = Array.from({ length: 10 }, (_, index) => day(index + 1, 4500));
    let changed: Design | undefined;
    const view = await show(house(), next => { changed = next; });
    expect(view.host.querySelector('[data-sun="sun_hours"]')!.getAttribute("data-source")).toBe("site");
    expect(view.host.textContent).toContain("from the weather of There");
    expect(window.localStorage.length).toBe(0);
    await view.click(view.host.querySelector('[data-action="calibrate-record"]'));
    await settle();
    expect(changed!.assumptions!.calibration).toBe(75);
    expect(view.host.textContent).toContain("Calibrated to 75 %");
    await view.unmount();
  });
});

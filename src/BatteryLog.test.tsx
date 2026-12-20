// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "./api";
import type { BatteryLogPoint, BatteryLogRead } from "./api/battery";
import { BatteryLogCard, LOG_ERRORS, LOG_PATIENCE_MS, logErrorKey, logPhase, logSamples, pointTime, stackPort } from "./BatteryLog";
import { locales, text } from "./i18n";

const point = (item: number, over: Partial<BatteryLogPoint> = {}): BatteryLogPoint => ({ item, date: "24-05-01", time: `${String(item).padStart(2, "0")}:30:00`, voltage_v: 52, current_a: -2, temperature_c: 21, cell_low_v: 3.46, cell_high_v: 3.48, ...over });
const read = (over: Partial<BatteryLogRead> = {}): BatteryLogRead => ({ id: "0000000000000001", node: "solar-1", port: 2, actor: "ana", created_at: "x", updated_at: "x", state: "requesting", parts: 0, points: [], ...over });

describe("reading the history a battery keeps itself", () => {
  it("has every sentence in the eight languages, one for every reason the server or the node may give", () => {
    const keys = ["bh_title", "bh_read", "bh_help", "bh_port", "bh_timeout_help", "bh_points", "bh_none", "bh_cells", "bh_cell_low", "bh_cell_high", "bh_err_generic",
      ...["idle", "requesting", "receiving", "done", "timeout", "error"].map(state => `bh_state_${state}`), ...LOG_ERRORS.map(code => `bh_err_${code}`)];
    const missing: string[] = [];
    for (const locale of locales) for (const key of keys) if (text(locale, key) === key) missing.push(`${locale}:${key}`);
    expect(missing).toEqual([]);
    expect(text("es", "bh_read")).toBe("Leer histórico de la batería");
  });

  it("tells a reason it knows and calls anything else a general failure", () => {
    expect(logErrorKey("not_pylontech")).toBe("bh_err_not_pylontech");
    expect(logErrorKey("disabled")).toBe("bh_err_disabled");
    expect(logErrorKey("something_new")).toBe("bh_err_generic");
    expect(logErrorKey(undefined)).toBe("bh_err_generic");
  });

  it("follows the read as the server tells it and gives up by itself when the server says nothing new for too long", () => {
    expect(logPhase(null, 0, 0)).toBe("idle");
    expect(logPhase(read(), 1000, 1000 + LOG_PATIENCE_MS)).toBe("requesting");
    expect(logPhase(read({ state: "receiving" }), 1000, 1001 + LOG_PATIENCE_MS)).toBe("timeout");
    expect(logPhase(read({ state: "done" }), 0, 10 * LOG_PATIENCE_MS)).toBe("done");
    expect(logPhase(read({ state: "error", error: "busy" }), 0, 0)).toBe("error");
    expect(logPhase(read({ state: "timeout" }), 0, 0)).toBe("timeout");
  });

  it("reads the battery's clock and draws the points in time order, leaving out a point whose clock cannot be read", () => {
    expect(pointTime({ date: "24-05-01", time: "13:30:00" })).toBe(new Date(2024, 4, 1, 13, 30, 0).getTime());
    for (const bad of [{ date: "24-13-01", time: "00:00:00" }, { date: "2024-05-01", time: "00:00:00" }, { date: "24-05-01", time: "25:00:00" }, { date: "24-05-00", time: "00:00:00" }]) expect(pointTime(bad)).toBeUndefined();
    const samples = logSamples([point(3), point(1, { soc_percent: 80 }), point(2, { date: "bad" })]);
    expect(samples.map(sample => sample.t)).toEqual([new Date(2024, 4, 1, 1, 30).getTime(), new Date(2024, 4, 1, 3, 30).getTime()]);
    expect(samples[0]).toMatchObject({ voltage_v: 52, current_a: -2, temperature_c: 21, cell_low_v: 3.46, cell_high_v: 3.48, soc_percent: 80 });
    expect("soc_percent" in samples[1]).toBe(false);
  });

  it("starts on the console port the node said for the stack, or on the first one", () => {
    expect(stackPort([{ n: 1 }, { n: 2, console_port: 3 }])).toBe(3);
    expect(stackPort([{ n: 1, console_port: 11 }])).toBe(1);
    expect(stackPort([])).toBe(1);
  });

  it("shows the button and nothing read before anyone asks", () => {
    const html = renderToStaticMarkup(createElement(BatteryLogCard, { t: key => text("en", key), origin: "http://armor.local", node: "solar-1", modules: [{ n: 1, console_port: 2 }] }));
    expect(html).toContain(text("en", "bh_read").replaceAll("'", "&#x27;"));
    expect(html).toContain('<option value="2" selected="">2</option>');
    expect(html).not.toContain("battery-log-state");
  });
});

describe("the calls of the battery's history name their route and never let an identifier out of its place", () => {
  const seen: Array<{ url: string; method: string; body: unknown }> = [];
  beforeEach(() => {
    seen.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      seen.push({ url, method: init.method ?? "GET", body: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());
  it("asks, lists and fetches", async () => {
    await api.batteryLogAsk("http://armor.local", { node: "solar-1", port: 2 });
    await api.batteryLogReads("http://armor.local", "solar-1", 2);
    await api.batteryLogReads("http://armor.local");
    await api.batteryLogRead("http://armor.local", "a/b c..");
    expect(seen.map(item => [item.method, new URL(item.url).pathname + new URL(item.url).search])).toEqual([
      ["POST", "/api/v1/solar/battery-history"],
      ["GET", "/api/v1/solar/battery-history?node=solar-1&port=2"],
      ["GET", "/api/v1/solar/battery-history"],
      ["GET", "/api/v1/solar/battery-history/a%2Fb%20c.."],
    ]);
    expect(seen[0].body).toEqual({ node: "solar-1", port: 2 });
  });
});

// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NoticesSection, noticeKindName, noticeKinds } from "./NoticesSection";
import { describeEvent } from "./history";
import { locales, requiredUiKeys, text } from "./i18n";
import { fakeServer, mount, typeInto, byText } from "./testLive";

const O = "http://armor.local:18080/";
const es = (key: string) => text("es", key);
const defaults = { network_port_opened: 3, "network_port_opened.high": 6, network_risky_port: 6, smoke: 10, panic: 10, duress_disarm: 10, "node.offline": 7, "alert.test": 10, "alarm.escalated": 10 };
const mine = { min_level: null, server_min_level: 5, effective_min_level: 5 };
const settings = { min_level: 5, group_window_s: 60, group_max_level: 6, levels: {}, defaults, mine };
afterEach(() => vi.unstubAllGlobals());

describe("the notice levels", () => {
  it("names every kind that can be changed, the least serious first, and leaves out what always arrives", () => {
    const kinds = noticeKinds(es, defaults);
    expect(kinds[0]).toBe("network_port_opened");
    expect(kinds).not.toContain("panic");
    expect(kinds).not.toContain("duress_disarm");
    expect(kinds).not.toContain("alert.test");
    for (const locale of locales) for (const key of Object.keys(defaults).filter(key => kinds.includes(key))) expect(noticeKindName(k => text(locale, k), key), `${locale} ${key}`).not.toMatch(/nl_|alarm_/);
  });

  it("lets an administrator change the minimum, the grouping and the level of one kind", async () => {
    const calls = fakeServer({ "GET /api/v1/notices": settings, "PUT /api/v1/notices": (body: unknown) => ({ ...settings, ...(body as object) }), "PUT /api/v1/notices/me": { ...mine, min_level: 8, effective_min_level: 8 } });
    const view = await mount(createElement(NoticesSection, { t: es, origin: O, isAdmin: true }));
    await typeInto(view.host.querySelector<HTMLSelectElement>(`select[aria-label="${es("nl_min")}"]`), "7");
    await typeInto(view.host.querySelector<HTMLSelectElement>('li[data-kind="network_port_opened"] select'), "2");
    await view.click(byText(view.host, es("nl_save")));
    expect(calls.find(call => call.method === "PUT" && call.path === "/api/v1/notices")?.body).toEqual({ min_level: 7, group_window_s: 60, group_max_level: 6, levels: { network_port_opened: 2 } });
    await typeInto(view.host.querySelector<HTMLSelectElement>(`select[aria-label="${es("nl_mine")}"]`), "8");
    await view.settle();
    expect(calls.find(call => call.path === "/api/v1/notices/me")?.body).toEqual({ min_level: 8 });
    await view.unmount();
  });

  it("lets anybody else choose only the minimum of their own phones, and go back to the server's", async () => {
    const calls = fakeServer({ "GET /api/v1/notices/me": { ...mine, min_level: 8 }, "PUT /api/v1/notices/me": mine });
    const view = await mount(createElement(NoticesSection, { t: es, origin: O, isAdmin: false }));
    expect(view.host.textContent).not.toContain(es("nl_server"));
    await typeInto(view.host.querySelector<HTMLSelectElement>("select"), "");
    await view.settle();
    expect(calls.at(-1)).toMatchObject({ method: "PUT", body: { min_level: null } });
    await view.unmount();
  });

  it("says so when the server has no notice levels", async () => {
    fakeServer({});
    const view = await mount(createElement(NoticesSection, { t: es, origin: O, isAdmin: true }));
    expect(view.host.querySelector('[role="status"]')?.textContent).toBeTruthy();
    await view.unmount();
  });

  it("writes a summary of the history with its counts, and every phrase in all eight languages", () => {
    const line = describeEvent({ id: 1, at: "2026-01-01T00:00:00Z", type: "alarm", alarm_id: "1", state: "raised", severity: "warning", source: "a", source_type: "network", code: "network_port_opened", count: 8, devices: 5 }, es);
    expect(line).toContain("8");
    expect(line).toContain("5");
    const wanted = requiredUiKeys.filter(key => key.startsWith("nl_"));
    expect(wanted.length).toBeGreaterThan(30);
    for (const locale of locales) for (const key of wanted) expect(text(locale, key).trim().length, `${locale} ${key}`).toBeGreaterThan(0);
  });
});

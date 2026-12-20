// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
/** The two permissions of the solar wall screen on the Security screen: off, a confirmation before turning one on, and shown as fixed when the environment of the server decides. */
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SecurityPanel } from "./SecurityPanel";
import { SessionUserContext } from "./sessionContext";
import { fakeServer, mount } from "./testLive";

const O = "http://armor.local:18080/";
const t = (key: string) => key;
const SETTINGS = { "panel.voice": false, "panel.silence": false };
const session = { user: { id: "u", username: "x", role: "admin" as const }, known: true, reason: "", refresh: () => undefined, capabilities: { version: 1, actions: { security_settings: true }, features: ["security_settings"] } };
const panel = () => createElement(SessionUserContext.Provider, { value: session as never }, createElement(SecurityPanel, { t, origin: O, isAdmin: true }));
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const choose = async (select: HTMLSelectElement, value: string) => { await act(async () => { select.value = value; select.dispatchEvent(new Event("change", { bubbles: true })); }); await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };

describe("the permissions of the solar wall screen", () => {
  it.each([["panelvoice", "panel.voice"], ["panelsilence", "panel.silence"]])("asks before turning %s on and sends it", async (id, key) => {
    const calls = fakeServer({ "GET /api/v1/security/settings": { settings: SETTINGS, locked: [] }, "PUT /api/v1/security/settings": (body: unknown) => ({ settings: { ...SETTINGS, ...(body as object) }, locked: [] }) });
    const view = await mount(panel());
    const select = () => view.host.querySelector<HTMLSelectElement>(`[data-testid=security-option-${id}] select`)!;
    expect(select().value).toBe("false");
    window.confirm = () => false;
    await choose(select(), "true");
    expect(calls.filter(call => call.method === "PUT")).toHaveLength(0);
    window.confirm = () => true;
    await choose(select(), "true");
    expect(calls.at(-1)).toEqual({ method: "PUT", path: "/api/v1/security/settings", body: { [key]: true } });
  });

  it("shows an option the environment fixes and does not let it be changed", async () => {
    fakeServer({ "GET /api/v1/security/settings": { settings: { ...SETTINGS, "panel.voice": true }, locked: ["panel.voice"] } });
    const view = await mount(panel());
    const fixed = view.host.querySelector<HTMLFieldSetElement>("[data-testid=security-option-panelvoice]")!;
    expect(fixed.disabled).toBe(true);
    expect(fixed.textContent).toContain("sec_opt_fixed");
    expect(view.host.querySelector<HTMLFieldSetElement>("[data-testid=security-option-panelsilence]")!.disabled).toBe(false);
  });
});

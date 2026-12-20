// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { SecurityPanel } from "./SecurityPanel";
import { SessionUserContext } from "./sessionContext";
import { text } from "./i18n";
import { fakeServer, mount, type Mounted } from "./testLive";

const O = "http://armor.local:18080/";
const t = (key: string) => text("en", key);
const session = { user: { id: "u", username: "x", role: "admin" as const }, known: true, reason: "", refresh: () => undefined, capabilities: { version: 1, actions: { security_settings: true }, features: ["security_settings"] } };
const panel = () => createElement(SessionUserContext.Provider, { value: session as never }, createElement(SecurityPanel, { t, origin: O, isAdmin: true }));
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const BENCH = { "admin.firmware_store": false, "admin.firmware_screen_push": false, "panel.firmware": false, "admin.firmware_unsigned_bench": false, "ingest.recording": false, "panel.proxy_http": false };
const SETTINGS = { ...BENCH, "admin.backup": false, "admin.cm5_update": false, "admin.app_updates": false, "admin.update_bundle": false, "media.rtsp_proxy": true, "alarm.arming_modes": false, "cameras.allow_public_hosts": false };
const route = (settings: Record<string, unknown>, defaults: Record<string, unknown> | undefined = settings, locked: string[] = []) => ({
  "GET /api/v1/security/settings": { settings, defaults, locked },
  "PUT /api/v1/security/settings": (body: unknown) => ({ settings: { ...settings, ...(body as object) }, defaults, locked }),
});
const q = (view: Mounted, selector: string) => view.host.querySelector<HTMLElement>(selector)!;
const level = (view: Mounted) => q(view, "[data-testid=security-summary]").dataset.level;
const typeIn = async (view: Mounted, value: string) => {
  const input = q(view, "[data-testid=security-search]") as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
};
const puts = (calls: Array<{ method: string }>) => calls.filter(call => call.method === "PUT");

describe("the arranged list of the security options (live)", () => {
  it("draws one section per topic with the number of options and how many are on, the Advanced one closed", async () => {
    fakeServer(route({ ...SETTINGS, "admin.firmware_store": true }));
    const view = await mount(panel());
    expect(q(view, "[data-testid=security-topic-updates-count]").textContent).toBe("8 options · 1 on");   // store, screen push, bench, screen update, app updates, machine update, bundle and backup
    expect(q(view, "[data-testid=security-topic-advanced]")).not.toBeNull();
    const advanced = q(view, "[data-testid=security-topic-advanced-toggle]");
    expect(advanced.getAttribute("aria-expanded")).toBe("false");
    expect(q(view, "#sec-topic-advanced").hidden).toBe(true);
    await view.click(advanced);
    expect(advanced.getAttribute("aria-expanded")).toBe("true");
    expect(q(view, "#sec-topic-advanced").hidden).toBe(false);
    await view.unmount();
  });

  it("gives each switch its short phrase, a help that opens with an i and a mark when its value lowers the security", async () => {
    fakeServer(route({ ...SETTINGS, "admin.backup": true }));
    const view = await mount(panel());
    const option = q(view, "[data-testid=security-option-backup]");
    expect(option.querySelector("legend")!.textContent).toContain(t("sec_opt_backup"));
    const info = q(view, "[data-testid=security-option-backup-info]");
    const help = q(view, "#sec-opt-help-backup");
    expect(info.tagName).toBe("BUTTON");
    expect(info.getAttribute("aria-controls")).toBe("sec-opt-help-backup");
    expect(info.getAttribute("aria-expanded")).toBe("false");
    expect(help.hidden).toBe(true);
    await view.click(info);
    expect(info.getAttribute("aria-expanded")).toBe("true");
    expect(help.hidden).toBe(false);
    expect(help.textContent).toBe(t("sec_opt_backup_help"));
    expect(q(view, "[data-testid=security-option-backup-lowers]").textContent).toBe(t("sec_org_lowers"));
    expect(view.host.querySelector("[data-testid=security-option-cm5update-lowers]")).toBeNull();   // off: nothing lowered
    await view.unmount();
  });

  it("finds options by what they say, ignoring accents, hides the topics without a match and tells when nothing matches", async () => {
    fakeServer(route(SETTINGS));
    const view = await mount(panel());
    await typeIn(view, "firmware");
    expect(q(view, "[data-testid=security-topic-updates]")).not.toBeNull();
    expect(view.host.querySelector("[data-testid=security-topic-alarm]")).toBeNull();
    expect(q(view, "[data-testid=security-search-count]").textContent).toMatch(/^\d+ options found$/);
    expect(q(view, "#sec-topic-updates").hidden).toBe(false);   // a topic with a hit opens by itself
    expect(view.host.querySelector("[data-testid=security-option-firmwarestore]")).not.toBeNull();
    expect(view.host.querySelector("[data-testid=security-option-backup]")).toBeNull();
    await typeIn(view, "TUNNEL camera");
    expect(view.host.querySelector("[data-testid=security-option-rtsp]")).not.toBeNull();
    await typeIn(view, "zzzz-nothing");
    expect(q(view, "[data-testid=security-search-empty]").textContent).toContain("zzzz-nothing");
    expect(view.host.querySelector("[data-testid=security-topic-updates]")).toBeNull();
    await typeIn(view, "");
    expect(view.host.querySelector("[data-testid=security-topic-updates]")).not.toBeNull();
    await view.unmount();
  });

  it("shows the traffic light: safe as shipped, changed when something differs, relaxed when a lowering option was moved", async () => {
    const defaults = { ...SETTINGS };
    fakeServer(route({ ...defaults }, defaults));
    let view = await mount(panel());
    expect(level(view)).toBe("safe");
    expect(q(view, "[data-testid=security-summary-level]").textContent).toBe(t("sec_org_level_safe"));
    await view.unmount();

    fakeServer(route({ ...defaults, "alarm.arming_modes": true }, defaults));
    view = await mount(panel());
    expect(level(view)).toBe("changed");
    expect(q(view, "[data-testid=security-summary]").textContent).toContain("1 options differ from the defaults");
    await view.unmount();

    fakeServer(route({ ...defaults, "media.rtsp_proxy": false }, defaults));
    view = await mount(panel());
    expect(level(view)).toBe("relaxed");
    expect(q(view, "[data-testid=security-summary-level]").textContent).toBe(t("sec_org_level_relaxed"));
    expect(q(view, "[data-testid=security-topic-cameras-lowered]")).not.toBeNull();
    expect(q(view, "#sec-topic-cameras").hidden).toBe(false);   // a topic with a lowered option starts open
    await view.unmount();
  });

  it("has a profile that shows what it changes before it saves, asks first when it lowers the security and sends one change with every key", async () => {
    const calls = fakeServer(route(SETTINGS));
    const view = await mount(panel());
    await view.click(q(view, "[data-testid=security-profile-bench]"));
    const preview = q(view, "[data-testid=security-profile-preview]");
    expect(preview.querySelectorAll("li")).toHaveLength(6);
    expect(preview.textContent).toContain(t("sec_org_lowers"));
    expect(preview.textContent).toContain(t("sec_opt_panelfirmware"));
    expect(puts(calls)).toHaveLength(0);   // looking changes nothing
    window.confirm = () => false;
    await view.click(q(view, "[data-testid=security-profile-apply]"));
    expect(puts(calls)).toHaveLength(0);
    window.confirm = () => true;
    await view.click(q(view, "[data-testid=security-profile-apply]"));
    expect(puts(calls)).toHaveLength(1);
    expect(calls.at(-1)).toEqual({ method: "PUT", path: "/api/v1/security/settings", body: Object.fromEntries(Object.keys(BENCH).map(key => [key, true])) });
    expect(view.host.querySelector("[data-testid=security-profile-preview]")).toBeNull();
    expect(level(view)).toBe("relaxed");
    await view.unmount();
  });

  it("can be cancelled, and the safe profile goes back to the defaults of the server without asking when nothing lowers", async () => {
    const defaults = { ...SETTINGS };
    const calls = fakeServer(route({ ...defaults, "admin.backup": true, "alarm.arming_modes": true }, defaults));
    const view = await mount(panel());
    await view.click(q(view, "[data-testid=security-profile-maintenance]"));
    expect(q(view, "[data-testid=security-profile-preview]")).not.toBeNull();
    await view.click(q(view, "[data-testid=security-profile-cancel]"));
    expect(view.host.querySelector("[data-testid=security-profile-preview]")).toBeNull();
    window.confirm = () => { throw new Error("no question expected"); };
    await view.click(q(view, "[data-testid=security-profile-safe]"));
    await view.click(q(view, "[data-testid=security-profile-apply]"));
    expect(calls.at(-1)).toEqual({ method: "PUT", path: "/api/v1/security/settings", body: { "admin.backup": false, "alarm.arming_modes": false } });
    await view.unmount();
  });

  it("does not offer the safe profile when the server did not say its defaults, and says there is nothing to change when it already matches", async () => {
    fakeServer(route({ ...SETTINGS, "admin.firmware_store": true, "admin.backup": true, "admin.cm5_update": true, "admin.app_updates": true, "admin.update_bundle": true }, null as never));
    const view = await mount(panel());
    await view.click(q(view, "[data-testid=security-profile-safe]"));
    expect(q(view, "[data-testid=security-profile-preview]").textContent).toContain(t("sec_org_preview_unavailable"));
    expect((q(view, "[data-testid=security-profile-apply]") as HTMLButtonElement).disabled).toBe(true);
    await view.click(q(view, "[data-testid=security-profile-maintenance]"));
    expect(q(view, "[data-testid=security-profile-preview]").textContent).toContain(t("sec_org_preview_none"));
    expect((q(view, "[data-testid=security-profile-apply]") as HTMLButtonElement).disabled).toBe(true);
    await view.unmount();
  });

  it("leaves an option the environment fixes out of a profile", async () => {
    const calls = fakeServer(route(SETTINGS, SETTINGS, ["admin.backup"]));
    const view = await mount(panel());
    await view.click(q(view, "[data-testid=security-profile-maintenance]"));
    expect(view.host.querySelector("[data-testid=security-preview-backup]")).toBeNull();
    window.confirm = () => true;
    await view.click(q(view, "[data-testid=security-profile-apply]"));
    expect(Object.keys((calls.at(-1)!.body as object))).not.toContain("admin.backup");
    await view.unmount();
  });

  it("is reachable with the keyboard and the screen reader: a search landmark with a label, buttons that say whether a section is open and a name on every selector", async () => {
    fakeServer(route(SETTINGS));
    const view = await mount(panel());
    const search = q(view, "[role=search]");
    expect(search.querySelector("label")!.textContent).toContain(t("sec_org_search_label"));
    expect(q(view, "[data-testid=security-search]").getAttribute("type")).toBe("search");
    for (const toggle of view.host.querySelectorAll<HTMLButtonElement>(".sec-topic-title > button")) {
      expect(toggle.getAttribute("aria-expanded"), toggle.textContent ?? "").toMatch(/^(true|false)$/);
      expect(view.host.querySelector(`#${toggle.getAttribute("aria-controls")}`), "the section it opens").not.toBeNull();
    }
    for (const select of view.host.querySelectorAll<HTMLSelectElement>(".sec-option select")) expect(select.getAttribute("aria-label")?.length, select.outerHTML).toBeGreaterThan(2);
    for (const info of view.host.querySelectorAll<HTMLButtonElement>(".sec-info")) { expect(info.type).toBe("button"); expect(info.getAttribute("aria-label")!.length).toBeGreaterThan(5); }
    expect(q(view, "[data-testid=security-summary]").getAttribute("role")).toBe("status");
    expect(q(view, "[data-testid=security-summary-level]").textContent!.length).toBeGreaterThan(2);   // the colour is never the only sign
    for (const button of view.host.querySelectorAll<HTMLButtonElement>("[data-testid^=security-profile-]")) if (button.tagName === "BUTTON" && /^security-profile-(safe|bench|maintenance)$/.test(button.dataset.testid!)) expect(button.getAttribute("aria-pressed")).toBe("false");
    await view.unmount();
  });

  it("still changes a single option through the same call, asking first when it lowers the security", async () => {
    const calls = fakeServer(route(SETTINGS));
    const view = await mount(panel());
    const select = q(view, "[data-testid=security-option-backup] select") as HTMLSelectElement;
    window.confirm = () => true;
    await act(async () => { select.value = "true"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    await view.settle();
    expect(calls.at(-1)).toEqual({ method: "PUT", path: "/api/v1/security/settings", body: { "admin.backup": true } });
    await view.unmount();
  });
});

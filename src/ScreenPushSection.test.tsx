// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScreenPushSection, jobLine, screenError } from "./ScreenPushSection";
import { ApiError, followScreenPush, passwordCanTravel, readScreenPush, startScreenPush, type ScreenPushJob, type StoreEntry } from "./api";
import { screenPushCatalogues } from "./screenPushText";
import { locales, requiredUiKeys, text } from "./i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ORIGIN = "http://127.0.0.1:8787";
const t = (key: string) => text("en", key);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const job = (over: Partial<ScreenPushJob> = {}): ScreenPushJob => ({ id: "job-1", panel_id: "screen-1", store_id: "solar-hmi:rev3:0.2.3", version: "0.2.3", state: "done", started: 1, total: 100, progress: 100, version_before: "0.2.2", version_after: "0.2.3", ...over });
const held = (version = "0.2.3"): StoreEntry => ({ id: `solar-hmi:rev3:${version}`, type: "solar-hmi", board: "rev3", project: "armor_solar_hmi", version, sha256: "a".repeat(64), size: 5_000_000, signature: "b".repeat(128), signed: true, uploaded_at: "2026-01-01T00:00:00Z", uploaded_by: "admin", source: "upload" });
const radar = (): StoreEntry => ({ ...held("1.0.0"), id: "radar:s3-eth:1.0.0", type: "radar", board: "s3-eth" });

type Call = { method: string; path: string; body?: Record<string, unknown> };
const calls: Call[] = [];
let answers: Record<string, () => Response | Promise<Response>> = {};
const SCREENS = { enabled: true, store_enabled: true, busy: false, screens: [{ id: "screen-1", address: "192.168.0.50", label: "Kitchen" }] };

beforeEach(() => {
  calls.length = 0;
  answers = { "GET /api/v1/admin/firmware/screen-push": () => json(SCREENS), "POST /api/v1/admin/firmware/screen-push": () => json({ id: "job-1" }, 202), "GET /api/v1/admin/firmware/screen-push/job-1": () => json(job()) };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname, method = init.method ?? "GET";
    calls.push({ method, path, ...(typeof init.body === "string" ? { body: JSON.parse(init.body) as Record<string, unknown> } : {}) });
    const answer = answers[`${method} ${path}`];
    return answer ? answer() : json({ error: "not_found" }, 404);
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("the order to the server to send firmware to the solar screen", () => {
  it("asks the server, never the screen, and sends the login once", async () => {
    expect((await readScreenPush(ORIGIN)).screens).toHaveLength(1);
    const id = await startScreenPush(ORIGIN, { panel_id: "screen-1", store_id: "solar-hmi:rev3:0.2.3", panel_user: " owner ", panel_password: "secret" });
    expect(id).toBe("job-1");
    expect(calls.map(call => `${call.method} ${call.path}`)).toEqual(["GET /api/v1/admin/firmware/screen-push", "POST /api/v1/admin/firmware/screen-push"]);
    expect(calls[1].body).toEqual({ panel_id: "screen-1", store_id: "solar-hmi:rev3:0.2.3", panel_user: "owner", panel_password: "secret" });
    expect(calls.every(call => !call.path.includes("/update/push") && !call.path.includes("/login"))).toBe(true);
  });

  it("checks the login before it asks for anything", async () => {
    const order = { panel_id: "screen-1", store_id: "x", panel_user: "owner", panel_password: "secret" };
    await expect(startScreenPush(ORIGIN, { ...order, panel_password: "" })).rejects.toMatchObject({ code: "no_panel_login" });
    await expect(startScreenPush(ORIGIN, { ...order, panel_user: "  " })).rejects.toMatchObject({ code: "no_panel_login" });
    await expect(startScreenPush(ORIGIN, { ...order, panel_password: "contraseña" })).rejects.toMatchObject({ code: "password_not_sendable" });
    expect(calls).toHaveLength(0);
    expect(passwordCanTravel("abc def!9")).toBe(true);
    expect(passwordCanTravel("ñ")).toBe(false);
  });

  it("gives the code the server gave", async () => {
    answers["POST /api/v1/admin/firmware/screen-push"] = () => json({ error: "firmware_screen_push_disabled" }, 403);
    await expect(startScreenPush(ORIGIN, { panel_id: "p", store_id: "s", panel_user: "o", panel_password: "p" })).rejects.toMatchObject({ status: 403, code: "firmware_screen_push_disabled" });
  });

  it("follows the job until it ends, telling each state", async () => {
    const states = ["checking", "uploading", "restarting", "done"] as const;
    let at = 0;
    answers["GET /api/v1/admin/firmware/screen-push/job-1"] = () => json(job({ state: states[Math.min(at++, 3)], progress: at * 25 }));
    const seen: string[] = [];
    const last = await followScreenPush(ORIGIN, "job-1", item => seen.push(item.state), { everyMs: 1 });
    expect(seen).toEqual([...states]);
    expect(last.state).toBe("done");
  });

  it("returns a failed job as it is, and gives up on one that never ends", async () => {
    answers["GET /api/v1/admin/firmware/screen-push/job-1"] = () => json(job({ state: "failed", error: "push_off" }));
    expect((await followScreenPush(ORIGIN, "job-1", () => undefined, { everyMs: 1 })).error).toBe("push_off");
    answers["GET /api/v1/admin/firmware/screen-push/job-1"] = () => json(job({ state: "restarting", progress: 80 }));
    await expect(followScreenPush(ORIGIN, "job-1", () => undefined, { everyMs: 1, limitMs: 20 })).rejects.toMatchObject({ code: "screen_not_back" });
  });
});

describe("the card that sends it", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); vi.stubGlobal("confirm", () => true); });
  afterEach(() => { act(() => root.unmount()); host.remove(); });

  const settle = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };
  const find = <T extends Element>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`);
  const type = async (id: string, value: string) => {
    const input = find<HTMLInputElement>(id)!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  let shown = 0;
  const show = async (packages: StoreEntry[] = [held(), radar()]) => { shown += 1; await act(async () => { root.render(createElement(ScreenPushSection, { key: shown, t, origin: ORIGIN, held: packages })); }); await settle(); };
  const click = async (id: string) => { await act(async () => { find<HTMLButtonElement>(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await settle(); await settle(); };

  it("offers the screens the server can reach and only the packages of the screen, and keeps the button shut until the login is given", async () => {
    await show();
    expect(find<HTMLSelectElement>("screen-push-screen")!.options[0].textContent).toBe("Kitchen · 192.168.0.50");
    expect([...find<HTMLSelectElement>("screen-push-package")!.options].map(option => option.value)).toEqual(["solar-hmi:rev3:0.2.3"]);
    expect(find<HTMLButtonElement>("screen-push-send")!.disabled).toBe(true);
    await type("screen-push-user", "owner");
    await type("screen-push-password", "secret");
    expect(find<HTMLButtonElement>("screen-push-send")!.disabled).toBe(false);
  });

  it("sends through the server, tells the result and clears the password", async () => {
    await show();
    await type("screen-push-user", "owner");
    await type("screen-push-password", "secret");
    await click("screen-push-send");
    expect(calls.map(call => `${call.method} ${call.path}`)).toEqual(["GET /api/v1/admin/firmware/screen-push", "POST /api/v1/admin/firmware/screen-push", "GET /api/v1/admin/firmware/screen-push/job-1", "GET /api/v1/admin/firmware/screen-push"]);
    expect(calls[1].body).toEqual({ panel_id: "screen-1", store_id: "solar-hmi:rev3:0.2.3", panel_user: "owner", panel_password: "secret" });
    expect(find("screen-push-message")!.textContent).toBe("The screen runs version 0.2.3.");
    expect(find<HTMLInputElement>("screen-push-password")!.value).toBe("");
  });

  it("sends nothing when the person says no", async () => {
    await show();
    await type("screen-push-user", "owner");
    await type("screen-push-password", "secret");
    vi.stubGlobal("confirm", () => false);
    await click("screen-push-send");
    expect(calls.some(call => call.method === "POST")).toBe(false);
  });

  it("tells in words what the screen refused and when it went back by itself", async () => {
    answers["GET /api/v1/admin/firmware/screen-push/job-1"] = () => json(job({ state: "failed", error: "push_off" }));
    await show();
    await type("screen-push-user", "owner");
    await type("screen-push-password", "secret");
    await click("screen-push-send");
    expect(find("screen-push-message")!.textContent).toContain("\"Firmware from Studio\"");
    answers["GET /api/v1/admin/firmware/screen-push/job-1"] = () => json(job({ state: "failed", error: "screen_went_back", rolled_back: true }));
    await type("screen-push-password", "secret");
    await click("screen-push-send");
    expect(find("screen-push-message")!.textContent).toContain("went back by itself");
  });

  it("says why it is closed when the server has it off, and offers nothing", async () => {
    answers["GET /api/v1/admin/firmware/screen-push"] = () => json({ enabled: false });
    await show();
    expect(find("screen-push-off")!.textContent).toContain("turned off");
    expect(find("screen-push-send")).toBeNull();
    answers["GET /api/v1/admin/firmware/screen-push"] = () => json({ enabled: true, store_enabled: false, screens: [] });
    await show();
    expect(find("screen-push-off")!.textContent).toContain("store of firmware packages is off");
  });

  it("says when there is no screen to reach or no package to send", async () => {
    answers["GET /api/v1/admin/firmware/screen-push"] = () => json({ ...SCREENS, screens: [] });
    await show([]);
    expect(find("screen-push-no-screens")).not.toBeNull();
    expect(find("screen-push-no-packages")).not.toBeNull();
    expect(find<HTMLButtonElement>("screen-push-send")!.disabled).toBe(true);
  });

  it("does not offer to send while another job runs", async () => {
    answers["GET /api/v1/admin/firmware/screen-push"] = () => json({ ...SCREENS, busy: true });
    await show();
    await type("screen-push-user", "owner");
    await type("screen-push-password", "secret");
    expect(find<HTMLButtonElement>("screen-push-send")!.disabled).toBe(true);
  });

  it("names a code it has no words for instead of hiding it, and writes the state of a running job", () => {
    expect(screenError(t, new ApiError(422, "not_newer"))).toContain("already runs");
    expect(screenError(t, new ApiError(500, "something_new"))).toContain("something_new");
    expect(jobLine(t, job({ state: "uploading", progress: 40 }))).toBe("Sending the image… 40 %");
  });
});

describe("the words of the screen push", () => {
  const codes = ["job_running", "firmware_screen_push_disabled", "firmware_store_disabled", "panel_not_pinned", "unknown_panel", "unknown_package", "wrong_image_kind", "bad_size", "no_panel_login", "password_not_sendable", "screen_unreachable",
    "screen_certificate_changed", "not_newer", "not_a_screen", "screen_went_back", "screen_not_back", "push_off", "not_signed_in", "wrong_credentials", "password_required", "signature_invalid", "image_invalid", "too_big", "forbidden",
    "package_corrupt", "package_unreadable", "package_bad_signature", "elevation_required", "generic"];
  const keys = ["sp_title", "sp_help", "sp_off", "sp_store_off", "sp_unreadable", "sp_no_screens", "sp_no_packages", "sp_screen", "sp_package", "sp_user", "sp_password", "sp_send", "sp_sending", "sp_confirm", "sp_state_checking", "sp_state_signing_in",
    "sp_state_uploading", "sp_state_restarting", "sp_done", "sp_went_back", ...codes.map(code => `sp_err_${code}`)];
  it("exist in the eight languages and are all asked for", () => {
    expect(locales).toHaveLength(8);
    const missing: string[] = [];
    for (const locale of locales) for (const key of keys) if ((screenPushCatalogues[locale]?.[key] ?? "").trim() === "") missing.push(`${locale}:${key}`);
    expect(missing).toEqual([]);
    expect(Object.keys(screenPushCatalogues.en).sort()).toEqual([...keys].sort());
    for (const key of keys) expect(requiredUiKeys, key).toContain(key);
  });
  it("keep their placeholders in every language", () => {
    for (const locale of locales) for (const key of ["sp_confirm", "sp_done"]) expect(screenPushCatalogues[locale]?.[key], `${locale}:${key}`).toContain("{0}");
  });
});

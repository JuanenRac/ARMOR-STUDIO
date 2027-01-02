// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppUpdatesPanel, appError, sha256Of } from "./AppUpdatesPanel";
import { ApiError, type AppRelease, type AppReleases } from "./api";
import { appUpdatesCatalogues } from "./appUpdatesText";
import { locales, text } from "./i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const O = "http://armor.local:8080";
const t = (key: string) => text("en", key);
const SHA = "a".repeat(64);
const phone: AppRelease = { app: "phone", package_name: "es.electrohobby3d.armor", version_name: "0.8.1.6", version_code: 78, size: 4_000_000, sha256: SHA, cert_sha256: ["b".repeat(64)], source: "upload", added_at: 1 };
const watch: AppRelease = { ...phone, app: "watch", version_name: "0.0.6", version_code: 6, source: "bundle" };

let host: HTMLDivElement;
let root: Root;
const calls: Array<{ method: string; url: string; headers: Headers }> = [];
let answer: AppReleases;
let refused = "";

beforeEach(() => {
  calls.length = 0;
  refused = "";
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? "GET", url, headers: new Headers(init.headers) });
    const posted = init.method === "POST";
    return new Response(JSON.stringify(posted ? (refused ? { error: refused } : phone) : answer), { status: posted && refused ? 409 : 200, headers: { "Content-Type": "application/json" } });
  }));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

const settle = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };
const show = async (next: AppReleases) => {
  answer = next;
  await act(async () => { root.render(createElement(AppUpdatesPanel, { t, origin: O })); });
  await settle();
};
const find = <T extends Element>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`);
const button = (label: string) => [...host.querySelectorAll("button")].filter(one => one.textContent === label);
const choose = async () => {
  const input = find<HTMLInputElement>("app-updates-file")!;
  Object.defineProperty(input, "files", { value: [new File(["apk"], "app.apk")], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
};
const type = async (value: string) => {
  const input = find<HTMLInputElement>("app-updates-sha")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const send = async () => { await act(async () => { button(t("au_upload"))[0]!.click(); }); await settle(); };

describe("the Android apps the machine offers", () => {
  it("says it is off and offers no way to send a file", async () => {
    await show({ enabled: false, max_bytes: 1, apps: [] });
    expect(find("app-updates-off")?.textContent).toContain("ARMOR_APP_UPDATES");
    expect(find("app-updates-file")).toBeNull();
  });

  it("shows what is held and lets only an uploaded one be removed", async () => {
    await show({ enabled: true, max_bytes: 200 * 1048576, apps: [phone, watch] });
    expect(host.textContent).toContain("0.8.1.6 (78)");
    expect(host.textContent).toContain("0.0.6 (6)");
    expect(button(t("au_remove"))).toHaveLength(1);
  });

  it("sends the file with the SHA-256 that was pasted", async () => {
    await show({ enabled: true, max_bytes: 200 * 1048576, apps: [] });
    await choose();
    await type(`${SHA.toUpperCase()} *app.apk`);
    await send();
    const sent = calls.find(call => call.method === "POST");
    expect(sent?.url).toBe(`${O}/api/v1/admin/apps/upload`);
    expect(sent?.headers.get("X-Armor-Sha256")).toBe(SHA);
    expect(host.textContent).toContain(`${t("au_uploaded")} ${t("au_app_phone")} 0.8.1.6`);
  });

  it("sends nothing when what was pasted is not a SHA-256", async () => {
    await show({ enabled: true, max_bytes: 200 * 1048576, apps: [] });
    await choose();
    await type("abc");
    await send();
    expect(calls.filter(call => call.method === "POST")).toHaveLength(0);
    expect(host.textContent).toContain(t("au_sha_bad"));
  });

  it("says why a file was refused", async () => {
    await show({ enabled: true, max_bytes: 200 * 1048576, apps: [] });
    refused = "not_newer";
    await choose();
    await send();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(t("au_err_not_newer"));
    expect(appError(t, new ApiError(409, "something_new"))).toBe(`${t("au_err_generic")} (something_new)`);
  });

  it("reads a SHA-256 alone or from the line of its file, and nothing else", () => {
    expect(sha256Of("")).toBe("");
    expect(sha256Of(`  ${SHA}  `)).toBe(SHA);
    expect(sha256Of("abc")).toBeNull();
  });

  it("has every phrase in the eight languages", () => {
    const ids = Object.keys(appUpdatesCatalogues.en);
    expect(Object.keys(appUpdatesCatalogues.pt ?? {}).sort()).toEqual([...ids].sort());
    for (const locale of locales) for (const id of ids) {
      const words = text(locale, id);
      expect(words, `${locale} ${id}`).not.toBe(id);
      expect(words.trim(), `${locale} ${id}`).not.toBe("");
    }
  });
});

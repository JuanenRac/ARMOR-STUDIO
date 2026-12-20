// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UpdateBundlePanel, bundleError, isRunning, nextState } from "./UpdateBundlePanel";
import { ApiError, type UpdateBundlePlan, type UpdateBundleState } from "./api";
import { locales, text } from "./i18n";
import { updateBundleCatalogues } from "./updateBundleText";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const O = "http://armor.local:8080";
const t = (key: string) => text("en", key);
const plan = (downgrade: boolean): UpdateBundlePlan => ({ plan_id: "a".repeat(24), name: "spring", downgrade, installable: true, created: 1, expires: 2,
  components: [{ component: "server", installed: "0.8.4.0", version: downgrade ? "0.8.3.0" : "0.8.4.1", action: downgrade ? "downgrade" : "update", changes: ["A new thing."] }] });
const state = (more: Partial<UpdateBundleState> = {}): UpdateBundleState => ({ enabled: true, reason: "", max_bytes: 300 * 1048576, busy: false, plan: null, report: null, job: null, ...more });

let host: HTMLDivElement;
let root: Root;
const calls: Array<{ method: string; url: string; body: unknown }> = [];
let answer: UpdateBundleState;

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? "GET", url, body: init.body });
    return new Response(JSON.stringify(init.method === "POST" ? { id: "job-1" } : answer), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  vi.stubGlobal("confirm", () => true);
  window.confirm = () => true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

const show = async (next: UpdateBundleState) => {
  answer = next;
  await act(async () => { root.render(createElement(UpdateBundlePanel, { t, origin: O })); });
  await act(async () => { await Promise.resolve(); });
};
const find = <T extends Element>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`);

describe("updating the machine from a file", () => {
  it("says it is off, and why, and offers no way to send a file", async () => {
    await show(state({ enabled: false, reason: "agent_switched_off" }));
    expect(find("update-bundle-off")?.textContent).toContain("ARMOR_MAINT_BUNDLE");
    expect(find("update-bundle-file")).toBeNull();
    expect(find("update-bundle-install")).toBeNull();
  });

  it("shows the versions and the changes of a file that was checked, and installs only when Install is pressed", async () => {
    await show(state({ plan: plan(false) }));
    const shown = find("update-bundle-plan")?.textContent ?? "";
    for (const words of ["0.8.4.0", "0.8.4.1", "A new thing."]) expect(shown).toContain(words);
    expect(find("update-bundle-password")).toBeNull();
    expect(calls.filter(call => call.method === "POST")).toHaveLength(0);
    await act(async () => { find<HTMLButtonElement>("update-bundle-install")!.click(); });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    const sent = calls.find(call => call.method === "POST");
    expect(sent?.url).toBe(`${O}/api/v1/admin/update-bundle/install`);
    expect(JSON.parse(sent?.body as string)).toEqual({ plan_id: "a".repeat(24), confirm: true });
  });

  it("warns about an older version and keeps Install shut until the password is typed", async () => {
    await show(state({ plan: plan(true) }));
    expect(host.textContent).toContain(t("ub_downgrade"));
    expect(find<HTMLInputElement>("update-bundle-password")?.type).toBe("password");
    expect(find<HTMLButtonElement>("update-bundle-install")?.disabled).toBe(true);
  });

  it("tells that the machine went back by itself", async () => {
    await show(state({ report: { name: "spring", state: "rolled_back", error: "unhealthy", detail: "armor-server", components: [{ component: "server", from: "0.8.4.0", to: "0.8.4.1", state: "rolled_back" }] } }));
    const alert = find("update-bundle-report")?.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(t("ub_state_rolled_back"));
    expect(alert?.textContent).toContain("armor-server");
  });

  it("keeps what it knows while the machine restarts in the middle of installing", () => {
    const working = state({ report: { name: "spring", state: "installing", error: "", detail: "", components: [] } });
    expect(isRunning(working.report)).toBe(true);
    expect(nextState(working, null)).toEqual({ state: working, waiting: true });
    expect(nextState(working, state({ enabled: false, reason: "not_answering" }))).toEqual({ state: working, waiting: true });
    const done = state({ report: { ...working.report!, state: "done" } });
    expect(nextState(working, done)).toEqual({ state: done, waiting: false });
    expect(nextState(done, null)).toEqual({ state: null, waiting: false });
  });

  it("has a sentence for each refusal and says the code of one it does not know", () => {
    expect(bundleError(t, new ApiError(422, "bundle_bad_signature"))).toBe(t("ub_err_bundle_bad_signature"));
    expect(bundleError(t, "something_new")).toBe(`${t("ub_err_generic")} (something_new)`);
  });

  it("has every phrase in the eight languages, in the Portuguese of Portugal too", () => {
    const ids = Object.keys(updateBundleCatalogues.en);
    expect(ids.length).toBeGreaterThan(60);
    expect(Object.keys(updateBundleCatalogues.pt ?? {}).sort()).toEqual([...ids].sort());
    expect(locales.length).toBe(8);
    for (const locale of locales) for (const id of ids) {
      const words = text(locale, id);
      expect(words, `${locale} ${id}`).not.toBe(id);
      expect(words.trim(), `${locale} ${id}`).not.toBe("");
    }
    expect(text("pt", "ub_title")).toContain("ficheiro");
  });
});

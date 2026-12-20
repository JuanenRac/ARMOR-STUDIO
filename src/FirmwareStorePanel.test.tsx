// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirmwareStorePanel, newestHeld, storeError, versionOlder } from "./FirmwareStorePanel";
import { ApiError, type FirmwareProbe, type StoreEntry, type StoreState } from "./api";
import { firmwareStoreCatalogues } from "./firmwareStoreText";
import { locales, text } from "./i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const O = "http://armor.local:8080";
const t = (key: string) => text("en", key);
const entry = (version: string, over: Partial<StoreEntry> = {}): StoreEntry => ({ id: `radar:s3-eth:${version}`, type: "radar", board: "s3-eth", project: "armor_radar", version, sha256: "a".repeat(64), size: 1_500_000, signature: "b".repeat(128), signed: true, uploaded_at: "2026-01-02T03:04:05.000Z", uploaded_by: "admin", source: "upload", ...over });

let host: HTMLDivElement;
let root: Root;
const calls: Array<{ method: string; url: string; headers: Headers }> = [];
let state: StoreState;
let refused = "";
let scanResults: unknown[] = [];

beforeEach(() => {
  calls.length = 0; refused = ""; scanResults = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? "GET", url, headers: new Headers(init.headers) });
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (init.method === "POST" && url.endsWith("/uploads")) return refused ? json({ error: refused }, 422) : json({ entry: entry("0.6.0"), added: true, archived: ["radar:s3-eth:0.3.0"] }, 201);
    if (init.method === "POST" && url.endsWith("/scan")) return json({ results: scanResults });
    if (init.method === "POST") return json({ entry: entry("0.5.0"), archived: [] });
    return json(state);
  }));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

const settle = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };
const show = async (next: StoreState, nodes: FirmwareProbe[] = []) => {
  state = next;
  await act(async () => { root.render(createElement(FirmwareStorePanel, { t, origin: O, nodes })); });
  await settle();
};
const find = <T extends Element>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`);
const button = (label: string) => [...host.querySelectorAll("button")].filter(one => one.textContent === label);
const choose = async (id: string, name: string) => {
  const input = find<HTMLInputElement>(id)!;
  Object.defineProperty(input, "files", { value: [new File(["x"], name)], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
};

describe("the store of firmware packages", () => {
  it("says it is off and offers no way to send a file", async () => {
    await show({ enabled: false });
    expect(find("firmware-store-off")?.textContent).toContain("ARMOR_FIRMWARE_STORE");
    expect(find("firmware-store-file")).toBeNull();
  });

  it("lists what is held and what is archived, with an action for each", async () => {
    await show({ enabled: true, keep: 3, held: [entry("0.5.0"), entry("0.4.0")], archived: [entry("0.1.0")] });
    expect(find("firmware-store-held")?.textContent).toContain("0.5.0");
    expect(find("firmware-store-held")?.textContent).toContain(t("fs_signed"));
    expect(button(t("fs_archive"))).toHaveLength(2);
    expect(find("firmware-store-archived")?.textContent).toContain("0.1.0");
    expect(button(t("fs_restore"))).toHaveLength(1);
    await act(async () => { button(t("fs_restore"))[0]!.click(); });
    await settle();
    const sent = calls.find(call => call.method === "POST");
    expect(sent?.url).toBe(`${O}/api/v1/admin/firmware/store/radar%3As3-eth%3A0.1.0/restore`);
  });

  it("sends the image with the name and the signature, and says what was archived", async () => {
    await show({ enabled: true, keep: 3, held: [], archived: [] });
    await choose("firmware-store-file", "armor_radar-s3-eth.bin");
    await choose("firmware-store-signature", "armor_radar-s3-eth.bin.sig2");
    await act(async () => { button(t("fs_upload"))[0]!.click(); });
    await settle();
    const sent = calls.find(call => call.method === "POST");
    expect(sent?.url).toBe(`${O}/api/v1/admin/firmware/store/uploads`);
    expect(sent?.headers.get("X-Firmware-Name")).toBe("armor_radar-s3-eth.bin");
    expect(host.textContent).toContain(`${t("fs_uploaded")} ${t("fs_type_radar")} s3-eth 0.6.0`);
    expect(host.textContent).toContain("radar:s3-eth:0.3.0");
  });

  it("says why a package was refused", async () => {
    await show({ enabled: true, keep: 3, held: [], archived: [] });
    refused = "bad_signature";
    await choose("firmware-store-file", "armor_radar-s3-eth.bin");
    await act(async () => { button(t("fs_upload"))[0]!.click(); });
    await settle();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(t("fs_err_bad_signature"));
    expect(storeError(t, new ApiError(422, "something_new"))).toBe(`${t("fs_err_generic")} (something_new)`);
  });

  it("reads the folder when asked and lists each file", async () => {
    await show({ enabled: true, keep: 3, held: [], archived: [] });
    scanResults = [{ file: "armor_radar-s3-eth.bin", result: "added", id: "radar:s3-eth:0.6.0" }, { file: "other.bin", result: "rejected", error: "no_signature" }];
    await act(async () => { button(t("fs_scan"))[0]!.click(); });
    await settle();
    expect(calls.some(call => call.method === "POST" && call.url.endsWith("/store/scan"))).toBe(true);
    expect(find("firmware-store-scan")?.textContent).toContain(`other.bin: ${t("fs_res_rejected")} (${t("fs_err_no_signature")})`);
  });

  it("shows for each node what it runs, what is available and how the last update went", async () => {
    const nodes: FirmwareProbe[] = [
      { address: "10.0.0.5", reachable: true, node_id: "radar-1", version: "0.4.0", board: "s3-eth", kind: "radar" },
      { address: "10.0.0.6", reachable: true, node_id: "radar-2", version: "0.5.0", board: "s3-eth", kind: "radar" },
      { address: "10.0.0.7", reachable: true, node_id: "alarm-1", version: "1.0.0", board: "s3-eth", kind: "alarm" },
      { address: "10.0.0.8", reachable: false },
    ];
    await show({ enabled: true, keep: 3, held: [entry("0.5.0")], archived: [], attempts: { "radar-1": { at: "2026-02-03T00:00:00.000Z", ok: false, error: "did_not_come_back", to_version: "0.5.0" } } }, nodes);
    const rows = [...(find("firmware-store-nodes")?.querySelectorAll("tbody tr") ?? [])].map(row => row.textContent ?? "");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain("0.5.0");                       // available for radar-1
    expect(rows[0]).toContain("did_not_come_back");
    expect(rows[1]).toContain(t("fs_up_to_date"));
    expect(rows[2]).toContain(t("fs_nothing_held"));
    expect(rows[1]).toContain(t("fs_attempt_none"));
  });

  it("compares versions the way the server does", () => {
    expect(versionOlder("0.9.0", "0.10.0")).toBe(true);
    expect(versionOlder("1.0", "1.0.0")).toBe(false);
    expect(newestHeld([entry("0.9.0"), entry("0.10.0"), entry("0.2.0", { board: "s3-wifi", id: "radar:s3-wifi:0.2.0" })], "radar", "s3-eth")?.version).toBe("0.10.0");
    expect(newestHeld([], "radar", "s3-eth")).toBeUndefined();
  });

  it("has every phrase in the eight languages", () => {
    const ids = Object.keys(firmwareStoreCatalogues.en);
    expect(Object.keys(firmwareStoreCatalogues.pt ?? {}).sort()).toEqual([...ids].sort());
    for (const locale of locales) for (const id of ids) {
      const words = text(locale, id);
      expect(words, `${locale} ${id}`).not.toBe(id);
      expect(words.trim(), `${locale} ${id}`).not.toBe("");
    }
  });
});

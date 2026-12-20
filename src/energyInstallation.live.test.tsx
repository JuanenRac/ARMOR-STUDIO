// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EnergyInstallation } from "./EnergyInstallation";
import { fakeServer, mount } from "./testLive";

const O = "http://armor.local:18080/";
const t = (key: string) => key;
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

const view = {
  revision: 3, effective_from: "2030-01-01T10:00:00.000Z", saved_by: "ana", history: [], warnings: [],
  topology: { inverters: [], groups: [{ id: "a", name: "Bank A", inverters: [], members: [] }] },
  sources: [{ kind: "battery", source: "n/pack", last_seen: "" }],
};
const button = (host: HTMLElement, words: string) => [...host.querySelectorAll("button")].find(item => item.textContent === words) ?? null;

describe("the installation card", () => {
  it("gives a source to a group, saves it with the revision it read, compares and downloads", async () => {
    const calls = fakeServer({
      "GET /api/v1/energy/topology": view,
      "PUT /api/v1/energy/topology": view,
      "GET /api/v1/energy/topology/check": { from: "", to: "", checks: [], paths: [] },
      "GET /api/v1/energy/export": {},
    });
    URL.createObjectURL = vi.fn(() => "blob:armor/1");
    URL.revokeObjectURL = vi.fn();
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this.download); });
    const mounted = await mount(createElement(EnergyInstallation, { t, origin: O }));
    await mounted.click(button(mounted.host, "ehx_show"));
    await mounted.settle();
    expect((button(mounted.host, "ehi_save") as HTMLButtonElement).disabled).toBe(true);
    const select = mounted.host.querySelector<HTMLSelectElement>("ul.energy-loose select")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(select, "a");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await mounted.click(button(mounted.host, "ehi_save"));
    expect(calls.find(call => call.method === "PUT")?.body).toEqual({ revision: 3, topology: { inverters: [], groups: [{ id: "a", name: "Bank A", inverters: [], members: [{ source: "n/pack" }] }] } });
    expect(mounted.host.textContent).toContain("ehi_saved");
    await mounted.click(button(mounted.host, "ehi_check"));
    expect(mounted.host.textContent).toContain("ehi_check_nothing");
    await mounted.click(button(mounted.host, "ehi_export"));
    await mounted.settle();
    expect(clicked[0]).toMatch(/^energy-history-.*\.jsonl\.gz$/);
    await mounted.unmount();
  });

  it("says that an older server does not have it", async () => {
    fakeServer({});
    const mounted = await mount(createElement(EnergyInstallation, { t, origin: O }));
    await mounted.click(button(mounted.host, "ehx_show"));
    await mounted.settle();
    expect(mounted.host.textContent).toContain("ehi_unavailable");
    await mounted.unmount();
  });
});

// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { EnergyCheckAnswer, EnergyTopology, EnergyTopologyView } from "./api/contract/armor-rest";
import { CheckResult, EnergyInstallation, InstallationView } from "./EnergyInstallation";
import { ENERGY_INSTALLATION_PT, energyInstallationCatalogues } from "./energyInstallationText";
import { subjectChoices } from "./energyAccountingModel";
import { addGroup, addInverter, assign, freeId, makePrincipal, placeOf, preferPath, removeGroup, removeInverter, toggleInverter, unassign } from "./energyTopology";

const empty: EnergyTopology = { groups: [], inverters: [] };
const t = (key: string) => key;

describe("the changes to the installation", () => {
  it("makes an id that nothing has, never the word for nobody", () => {
    expect([freeId("Casa Ñ 1", [], "x"), freeId("Bank", ["bank", "bank-2"], "x"), freeId("電池", [], "group"), freeId("unassigned", [], "x")]).toEqual(["casa-n-1", "bank-3", "group", "unassigned-2"]);
  });

  it("keeps every source in one place, and a stack and its module never both", () => {
    let topology = addGroup(addGroup(empty, "A"), "B");
    topology = assign(topology, "battery", "n/pack", "a");
    topology = assign(topology, "battery", "n/pack", "b");
    expect(topology.groups.map(item => item.members.length)).toEqual([0, 1]);
    topology = assign(topology, "battery", "n/pack/1", "a");
    expect(topology.groups.map(item => item.members.map(member => member.source))).toEqual([["n/pack/1"], []]);
    topology = assign(topology, "battery", "n/pack", "b");
    expect(topology.groups.map(item => item.members.map(member => member.source))).toEqual([[], ["n/pack"]]);
    expect([placeOf(topology, "battery", "n/pack"), placeOf(topology, "battery", "m/pack")]).toEqual(["b", ""]);
    expect(removeGroup(unassign(topology, "battery", "n/pack"), "a").groups).toEqual([{ id: "b", name: "B", inverters: [], members: [] }]);
  });

  it("orders the paths of an inverter and forgets a preference for a path that is gone", () => {
    let topology = addGroup(addInverter(empty, "Big"), "Bank");
    topology = assign(assign(topology, "inverter", "n/inv", "big"), "inverter", "w/inv", "big");
    topology = preferPath(makePrincipal(topology, "big", "w/inv"), "big", "load", "n/inv");
    expect(topology.inverters[0]!.paths.map(item => item.source)).toEqual(["w/inv", "n/inv"]);
    expect(topology.inverters[0]!.prefer).toEqual({ load: "n/inv" });
    expect(unassign(topology, "inverter", "n/inv").inverters[0]).toEqual({ id: "big", name: "Big", paths: [{ source: "w/inv" }] });
    expect(preferPath(topology, "big", "load", "").inverters[0]!.prefer).toBeUndefined();
    topology = toggleInverter(topology, "bank", "big");
    expect(topology.groups[0]!.inverters).toEqual(["big"]);
    expect(toggleInverter(topology, "bank", "big").groups[0]!.inverters).toEqual([]);
    expect(removeInverter(topology, "big")).toEqual({ inverters: [], groups: [{ id: "bank", name: "Bank", inverters: [], members: [] }] });
  });

  it("offers the groups, the inverters and what nobody owns to the energy accounting", () => {
    const subjects = [{ kind: "battery" as const, id: "n/pack", first_seen: "", last_seen: "" }, { kind: "inverter" as const, id: "n/inv", first_seen: "", last_seen: "" }];
    const topology: EnergyTopology = { groups: [{ id: "a", name: "A", inverters: [], members: [] }], inverters: [{ id: "big", name: "Big", paths: [] }] };
    expect(subjectChoices("battery", subjects, topology).map(item => item.value)).toEqual(["battery:total", "battery:@a", "battery:@unassigned", "battery:n/pack"]);
    expect(subjectChoices("inverter", subjects, topology).map(item => item.value)).toEqual(["inverter:total", "inverter:@big", "inverter:@unassigned", "inverter:n/inv"]);
    expect(subjectChoices("battery", subjects, empty).map(item => item.value)).toEqual(["battery:total", "battery:n/pack"]);
  });
});

describe("the installation on the screen", () => {
  const data: EnergyTopologyView = {
    revision: 1, effective_from: "2030-01-01T10:00:00.000Z", saved_by: "ana", history: [],
    topology: { inverters: [{ id: "big", name: "Big", paths: [{ source: "n/inv" }, { source: "w/inv" }] }], groups: [{ id: "a", name: "Bank A", inverters: ["big"], members: [{ source: "n/pack", serial: "S1" }] }] },
    sources: [
      { kind: "battery", source: "n/pack", name: "Pack", last_seen: "", owner: "a" }, { kind: "battery", source: "n/pack/1", last_seen: "" },
      { kind: "battery", source: "m/pack", serial: "S2", last_seen: "" }, { kind: "inverter", source: "x/inv", last_seen: "" },
    ],
    warnings: [{ code: "moved", kind: "battery", source: "m/pack", was: "n/pack" }],
  };

  it("shows the places, their paths, what is loose and what to look at", () => {
    const html = renderToStaticMarkup(createElement(InstallationView, { t, data, topology: data.topology, change: () => undefined }));
    for (const text of ["Bank A", "Big", "Pack · n/pack", "(S1)", "ehi_principal", "ehi_backup", "ehi_magnitude_pv", "m/pack (S2)", "x/inv", "ehi_warn_moved"]) expect(html).toContain(text);
    expect(html).not.toContain("n/pack/1");   // its whole stack has a place
    expect(renderToStaticMarkup(createElement(InstallationView, { t, data: { ...data, effective_from: null, sources: [], warnings: [] }, topology: empty, change: () => undefined }))).toContain("ehi_loose_none");
  });

  it("shows what agrees and what does not, and asks for nothing until it is opened", () => {
    const answer: EnergyCheckAnswer = {
      from: "", to: "", paths: [{ inverter: "big", hours_compared: 3, hours_disagree: 1 }],
      checks: [{ groups: ["a"], inverters: ["big"], hours_compared: 5, group_charge_wh: 1500, inverter_charge_wh: 900, group_discharge_wh: 0, inverter_discharge_wh: 0, verdict: "mismatch" }],
    };
    const html = renderToStaticMarkup(createElement(CheckResult, { t, answer }));
    expect(html).toContain("ehi_verdict_mismatch");
    expect(html).toContain("1.50 kWh");
    expect(html).toContain("ehi_paths_differ");
    expect(renderToStaticMarkup(createElement(CheckResult, { t, answer: { from: "", to: "", checks: [], paths: [] } }))).toContain("ehi_check_nothing");
    const closed = renderToStaticMarkup(createElement(EnergyInstallation, { t, origin: "" }));
    expect(closed).toContain("ehx_show");
    expect(closed).not.toContain("ehi_save");
  });

  it("has every phrase in the eight languages", () => {
    expect(Object.keys(ENERGY_INSTALLATION_PT).sort()).toEqual(Object.keys(energyInstallationCatalogues.en).sort());
    for (const code of ["unassigned", "serial_changed", "moved", "silent"]) expect(energyInstallationCatalogues.en[`ehi_warn_${code}`]).toBeTruthy();
  });
});

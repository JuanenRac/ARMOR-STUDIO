/**
 * Solar Designer examples: an empty drawing, and a small installation with two hybrid inverters in parallel, two rack batteries, a solar node, a wall screen and the server.
 * The figures are round example values, not the ones of any real equipment.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { EMPTY_DESIGN, type Design, type PropValue } from "./model";
import { addElement, addFrame, connect, setProp } from "./ops";

export const emptyDesign = (): Design => ({ ...EMPTY_DESIGN, elements: [], wires: [], frames: [] });

export function examplePreset(t: (key: string) => string): Design {
  let design = emptyDesign();
  const ids: Record<string, string> = {};
  const place = (name: string, kind: string, x: number, y: number, props: Record<string, PropValue> = {}, label = "") => {
    const added = addElement(design, kind, x, y, label);
    if (!added) return;
    design = added.design;
    ids[name] = added.id;
    for (const [key, value] of Object.entries(props)) design = setProp(design, added.id, key, value);
  };
  const join = (a: string, from: string, b: string, to: string) => {
    const result = connect(design, { element: ids[a], port: from }, { element: ids[b], port: to });
    if (result.ok) design = result.design;
  };
  const panels = { module_wp: 450, series: 8, strings: 1, voc_v: 49.5 };
  const inverter = { rated_w: 5000, nominal_dc_v: 48, max_pv_voc_v: 500, max_pv_w: 6000, parallel_group: "A" };
  const rack = { nominal_v: 51.2, capacity_ah: 100 };
  const framed = addFrame(design, 0, 0, 380, 340, t("sold_el_pv-array"));
  if (framed) design = framed.design;
  place("pv1", "pv-array", 40, 60, panels, `${t("sold_el_pv-array")} 1`);
  place("pv2", "pv-array", 40, 220, panels, `${t("sold_el_pv-array")} 2`);
  place("iso1", "pv-isolator", 240, 60);
  place("iso2", "pv-isolator", 240, 220);
  place("inv1", "inverter-hybrid", 480, 40, inverter, `${t("sold_el_inverter-hybrid")} 1`);
  place("inv2", "inverter-hybrid", 480, 280, inverter, `${t("sold_el_inverter-hybrid")} 2`);
  place("grid", "grid", 240, 360);
  place("bus", "busbar-ac", 720, 120);
  place("load", "load-ac", 860, 160, { power_w: 1500, hours_day: 6 });
  place("dcbus", "busbar-dc", 400, 440);
  place("bat1", "battery-rack", 520, 520, rack, `${t("sold_el_battery-rack")} 1`);
  place("bat2", "battery-rack", 720, 520, rack, `${t("sold_el_battery-rack")} 2`);
  place("node", "solar-node", 160, 560);
  place("server", "server", -120, 440);
  place("screen", "solar-screen", -120, 600);
  join("pv1", "pv", "iso1", "in"); join("iso1", "out", "inv1", "pv");
  join("pv2", "pv", "iso2", "in"); join("iso2", "out", "inv2", "pv");
  join("grid", "out", "inv1", "acin"); join("grid", "out", "inv2", "acin");
  join("inv1", "acout", "bus", "a"); join("inv2", "acout", "bus", "a"); join("bus", "b", "load", "in");
  join("inv1", "bat", "dcbus", "t"); join("inv2", "bat", "dcbus", "a");
  join("dcbus", "b", "bat1", "dc"); join("dcbus", "b", "bat2", "dc");
  join("inv1", "par", "inv2", "par");
  join("node", "s1", "inv1", "com"); join("node", "s2", "bat1", "com"); join("bat1", "com", "bat2", "com");
  join("server", "net", "node", "net"); join("server", "net", "screen", "net");
  return design;
}

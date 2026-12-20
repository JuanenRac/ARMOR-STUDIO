// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from "vitest";
import type { SolarDeviceView, SolarRegistration } from "../solarModel";
import type { RoofItem } from "../domain";
import type { Design as ElectricalDesign } from "../electrical/model";
import type { Design as NetworkDesign } from "../network/model";
import { analyse, reach } from "./analysis";
import { addEquipment, addRoofArray, crossReferences, knownEquipment, liveOf, missingEquipment, roofPanels } from "./links";
import { arrayPeakW, designBounds, EMPTY_DESIGN, KINDS, kindDef, portEnd, stringVoc, summaryOf, wireEnds, wireRoute, type Design } from "./model";
import { addElement, addFrame, canConnect, connect, duplicateElement, elementsInFrame, moveElement, nudgeElements, removeElement, removeFrame, removeWire, renameElement, setBinding, setProp, setWirePoints, updateFrame, updateWire } from "./ops";
import { applySolarDoc, buildSolarDoc, parseSolarDoc, SOLAR_SCHEMA, solarKey } from "./sync";

/** A drawing with the elements asked for, side by side; their ids are `<kind>-01`, `-02`... */
function drawing(...kinds: string[]): Design {
  return kinds.reduce((design, kind, index) => addElement(design, kind, index * 200, 0)!.design, EMPTY_DESIGN);
}
const join = (design: Design, from: [string, string], to: [string, string]): Design => {
  const result = connect(design, { element: from[0], port: from[1] }, { element: to[0], port: to[1] });
  if (!result.ok) throw new Error(`${from} ${to}: ${result.error}`);
  return result.design;
};
const codes = (design: Design) => analyse(design).issues.map(issue => issue.code);

describe("the catalogue of the solar designer", () => {
  it("has a size, ports inside the element and a default inside its limits for every kind", () => {
    for (const def of KINDS) {
      expect(def.w * def.h, def.kind).toBeGreaterThan(0);
      for (const port of def.ports) { expect(port.at, `${def.kind}/${port.id}`).toBeGreaterThan(0); expect(port.at).toBeLessThan(1); }
      expect(new Set(def.ports.map(port => port.id)).size, def.kind).toBe(def.ports.length);
      for (const prop of def.props) {
        const value = def.defaults[prop.key];
        if (prop.type === "number") { expect(value, `${def.kind}.${prop.key}`).toBeGreaterThanOrEqual(prop.min); expect(value).toBeLessThanOrEqual(prop.max); }
        else if (prop.type === "choice") expect(prop.choices, `${def.kind}.${prop.key}`).toContain(value);
        else expect(typeof value, `${def.kind}.${prop.key}`).toBe("string");
      }
    }
  });

  it("covers inverters of several types, batteries of several types, panels, solar nodes and the wall screen", () => {
    for (const kind of ["pv-array", "inverter-hybrid", "inverter-offgrid", "inverter-grid", "mppt", "battery-rack", "battery-bms", "battery-lead", "solar-node", "solar-screen"]) expect(kindDef(kind), kind).toBeDefined();
    expect(kindDef("inverter-hybrid")!.ports.some(port => port.domain === "parallel")).toBe(true);
  });

  it("adds up the panels and writes a short line under each element", () => {
    let design = drawing("pv-array");
    design = setProp(setProp(setProp(setProp(design, "pv-array-01", "module_wp", 450), "pv-array-01", "series", 8), "pv-array-01", "strings", 2), "pv-array-01", "voc_v", 49.5);
    expect(arrayPeakW(design.elements[0])).toBe(7200);
    expect(stringVoc(design.elements[0])).toBe(396);
    expect(summaryOf(design.elements[0])).toBe("2 × 8 = 16 · 7200 Wp");
    expect(summaryOf(drawing("battery-rack").elements[0])).toBe("48 V");
    expect(summaryOf(drawing("solar-node").elements[0])).toBe("");
    for (const def of KINDS) expect(() => summaryOf(drawing(def.kind).elements[0])).not.toThrow();
  });
});

describe("the cables of a solar drawing", () => {
  it("join ports of the same line only", () => {
    const design = drawing("pv-array", "inverter-hybrid", "battery-rack");
    expect(canConnect(design, { element: "pv-array-01", port: "pv" }, { element: "inverter-hybrid-01", port: "pv" })).toBeUndefined();
    expect(canConnect(design, { element: "pv-array-01", port: "pv" }, { element: "battery-rack-01", port: "dc" })).toBe("domain");
    expect(canConnect(design, { element: "pv-array-01", port: "pv" }, { element: "pv-array-01", port: "pv" })).toBe("same_element");
    expect(canConnect(design, { element: "pv-array-01", port: "none" }, { element: "battery-rack-01", port: "dc" })).toBe("unknown_port");
    const joined = join(design, ["pv-array-01", "pv"], ["inverter-hybrid-01", "pv"]);
    expect(canConnect(joined, { element: "inverter-hybrid-01", port: "pv" }, { element: "pv-array-01", port: "pv" })).toBe("exists");
  });

  it("take data cables only between a node and equipment, an inverter and a battery, or two batteries", () => {
    const design = drawing("solar-node", "solar-node", "inverter-hybrid", "inverter-hybrid", "battery-rack", "battery-rack");
    const comm = (a: [string, string], b: [string, string]) => canConnect(design, { element: a[0], port: a[1] }, { element: b[0], port: b[1] });
    expect(comm(["solar-node-01", "s1"], ["solar-node-02", "s1"])).toBe("comm_pair");
    expect(comm(["inverter-hybrid-01", "com"], ["inverter-hybrid-02", "com"])).toBe("comm_pair");
    expect(comm(["solar-node-01", "s1"], ["inverter-hybrid-01", "com"])).toBeUndefined();
    expect(comm(["solar-node-01", "s2"], ["battery-rack-01", "com"])).toBeUndefined();
    expect(comm(["inverter-hybrid-01", "com"], ["battery-rack-01", "com"])).toBeUndefined();
    expect(comm(["battery-rack-01", "com"], ["battery-rack-02", "com"])).toBeUndefined();
    expect(comm(["inverter-hybrid-01", "par"], ["inverter-hybrid-02", "par"])).toBeUndefined();
  });

  it("take network cables only to the server, and one only on a port for one cable", () => {
    let design = drawing("server", "solar-node", "solar-screen", "pv-isolator", "pv-array", "pv-array");
    expect(canConnect(design, { element: "solar-node-01", port: "net" }, { element: "solar-screen-01", port: "net" })).toBe("net_pair");
    design = join(design, ["server-01", "net"], ["solar-node-01", "net"]);
    design = join(design, ["server-01", "net"], ["solar-screen-01", "net"]);
    design = join(design, ["pv-array-01", "pv"], ["pv-isolator-01", "in"]);
    expect(canConnect(design, { element: "pv-array-02", port: "pv" }, { element: "pv-isolator-01", port: "in" })).toBe("busy");
  });

  it("keep their own points through moves of the elements and go along when both ends move together", () => {
    let design = join(drawing("pv-array", "inverter-hybrid"), ["pv-array-01", "pv"], ["inverter-hybrid-01", "pv"]);
    const auto = wireRoute(design, design.wires[0]);
    expect(auto.length).toBeGreaterThan(3);
    design = setWirePoints(design, "wire-01", [{ x: 160, y: -60 }, { x: 180, y: 200 }]);
    expect(wireRoute(design, design.wires[0])).toContainEqual({ x: 160, y: -60 });
    const moved = moveElement(design, "pv-array-01", 0, 300);
    expect(moved.wires[0].points).toEqual(design.wires[0].points);
    expect(wireRoute(moved, moved.wires[0])[0]).toEqual({ x: 120, y: 336 });
    expect(nudgeElements(design, ["pv-array-01"], 20, 20).wires[0].points).toEqual(design.wires[0].points);
    expect(nudgeElements(design, ["pv-array-01", "inverter-hybrid-01"], 20, 20).wires[0].points).toEqual([{ x: 180, y: -40 }, { x: 200, y: 220 }]);
    expect("points" in setWirePoints(design, "wire-01", undefined).wires[0]).toBe(false);
    expect("points" in setWirePoints(design, "wire-01", []).wires[0]).toBe(false);
    expect(designBounds(design)!.minY).toBe(-60);
  });

  it("keep their data, and a kind of link only where it fits", () => {
    let design = join(drawing("solar-node", "battery-rack"), ["solar-node-01", "s1"], ["battery-rack-01", "com"]);
    design = updateWire(design, "wire-01", { link: "rs485", length_m: 3, label: "bank", section_mm2: 0.5 });
    expect(design.wires[0]).toMatchObject({ link: "rs485", length_m: 3, label: "bank", section_mm2: 0.5 });
    expect(updateWire(design, "wire-01", { link: "ethernet" }).wires[0].link).toBe("rs485");
    const bare = updateWire(design, "wire-01", { link: "", length_m: null, section_mm2: null, label: "" }).wires[0];
    expect(Object.keys(bare).sort()).toEqual(["from", "id", "to"]);
    expect(updateWire(design, "wire-99", { label: "x" })).toBe(design);
    expect(removeWire(design, "wire-01").wires).toEqual([]);
    expect(wireEnds(design, { id: "x", from: { element: "none", port: "pv" }, to: { element: "battery-rack-01", port: "dc" } })).toBeUndefined();
    expect(portEnd(design.elements[1], "none")).toBeUndefined();
  });
});

describe("the elements and frames", () => {
  it("are renamed, set, tied, copied and removed with their cables", () => {
    let design = join(drawing("pv-array", "inverter-hybrid"), ["pv-array-01", "pv"], ["inverter-hybrid-01", "pv"]);
    design = renameElement(design, "inverter-hybrid-01", "West");
    design = setBinding(design, "inverter-hybrid-01", { solar: "casa/axpert-1" });
    expect(design.elements[1]).toMatchObject({ name: "West", bind: { solar: "casa/axpert-1" } });
    expect(setBinding(design, "inverter-hybrid-01", { solar: "Bad Key" }).elements[1].bind).toBeUndefined();
    expect(setBinding(design, "pv-array-01", { solar: "casa/axpert-1" }).elements[0].bind).toBeUndefined();
    expect(setProp(design, "inverter-hybrid-01", "phase", "l4")).toBe(design);
    expect(setProp(design, "inverter-hybrid-01", "nothing", 1)).toBe(design);
    expect(setProp(design, "inverter-hybrid-01", "rated_w", 1e9).elements[1].props.rated_w).toBe(500000);
    const copy = duplicateElement(design, "inverter-hybrid-01")!;
    expect(copy.design.elements[2].bind).toBeUndefined();
    const node = setProp(drawing("solar-node"), "solar-node-01", "node_id", "solar-1");
    expect(duplicateElement(node, "solar-node-01")!.design.elements[1].props.node_id).toBe("");
    expect(duplicateElement(design, "none")).toBeUndefined();
    expect(removeElement(design, "pv-array-01").wires).toEqual([]);
    expect(addElement(design, "nothing", 0, 0)).toBeUndefined();
  });

  it("frames carry the elements inside them", () => {
    const framed = addFrame(drawing("pv-array"), -20, -20, 200, 140)!;
    expect(elementsInFrame(framed.design, framed.design.frames[0])).toEqual(["pv-array-01"]);
    const changed = updateFrame(framed.design, framed.id, { name: "Roof", x: 400, y: 400, w: 10, h: 10, colour: "rose" });
    expect(changed.frames[0]).toMatchObject({ name: "Roof", w: 80, h: 60, colour: "rose" });
    expect(removeFrame(changed, framed.id).frames).toEqual([]);
  });
});

describe("the checks of a solar drawing", () => {
  it("say which ports are still to be connected and add up the totals", () => {
    let design = drawing("pv-array", "inverter-hybrid", "battery-rack");
    expect(codes(design).filter(code => code === "open_port")).toHaveLength(3);
    design = setProp(setProp(design, "battery-rack-01", "capacity_ah", 100), "inverter-hybrid-01", "rated_w", 5000);
    design = setProp(setProp(design, "pv-array-01", "module_wp", 400), "pv-array-01", "series", 10);
    expect(analyse(design).totals).toMatchObject({ panels: 10, pv_wp: 4000, inverters: 1, inverter_w: 5000, batteries: 1, battery_kwh: 4.8 });
  });

  it("find a string with too much voltage or power for what takes it, through the isolator in between", () => {
    let design = drawing("pv-array", "pv-isolator", "mppt");
    design = join(design, ["pv-array-01", "pv"], ["pv-isolator-01", "in"]);
    design = join(design, ["pv-isolator-01", "out"], ["mppt-01", "pv"]);
    design = setProp(setProp(setProp(design, "pv-array-01", "voc_v", 50), "pv-array-01", "series", 10), "pv-array-01", "module_wp", 450);
    design = setProp(setProp(design, "mppt-01", "max_pv_voc_v", 450), "mppt-01", "max_pv_w", 3000);
    expect(reach(design, "mppt-01", "pv", "pv").map(item => item.id)).toEqual(["pv-array-01"]);
    expect(codes(design)).toContain("pv_voc");
    expect(codes(design)).toContain("pv_power");
    const fine = setProp(setProp(design, "mppt-01", "max_pv_voc_v", 600), "mppt-01", "max_pv_w", 6000);
    expect(codes(fine)).not.toContain("pv_voc");
    expect(codes(fine)).not.toContain("pv_power");
  });

  it("find a battery of another voltage than its inverter, and accept a 51.2 V one on a 48 V inverter", () => {
    let design = join(drawing("inverter-hybrid", "battery-rack"), ["inverter-hybrid-01", "bat"], ["battery-rack-01", "dc"]);
    expect(codes(setProp(design, "battery-rack-01", "nominal_v", 51.2))).not.toContain("dc_voltage");
    design = setProp(design, "battery-rack-01", "nominal_v", 24);
    expect(codes(design)).toContain("dc_voltage");
    // two of 24 V in series make the bank of 48 V
    expect(codes(setProp(design, "battery-rack-01", "series", 2))).not.toContain("dc_voltage");
    expect(summaryOf(setProp(setProp(setProp(design, "battery-rack-01", "series", 2), "battery-rack-01", "parallel", 3), "battery-rack-01", "capacity_ah", 100).elements[1])).toBe("48 V · 300 Ah");
  });

  it("check the inverters put in parallel", () => {
    let design = drawing("inverter-hybrid", "inverter-hybrid", "busbar-ac");
    design = setProp(design, "inverter-hybrid-01", "parallel_group", "A");
    expect(codes(design)).toContain("parallel_missing");
    design = setProp(design, "inverter-hybrid-02", "parallel_group", "A");
    design = join(design, ["inverter-hybrid-01", "par"], ["inverter-hybrid-02", "par"]);
    expect(codes(design)).toContain("parallel_ac");
    design = join(design, ["inverter-hybrid-01", "acout"], ["busbar-ac-01", "a"]);
    design = join(design, ["inverter-hybrid-02", "acout"], ["busbar-ac-01", "a"]);
    expect(codes(design).filter(code => code.startsWith("parallel"))).toEqual([]);
    expect(codes(setProp(design, "inverter-hybrid-02", "model", "other"))).toContain("parallel_model");
    expect(codes(setProp(design, "inverter-hybrid-02", "nominal_dc_v", 24))).toContain("parallel_kind");
    expect(codes(setProp(design, "inverter-hybrid-02", "parallel_group", "B"))).toContain("parallel_group");
  });

  it("say when what is drawn does not match who reads what", () => {
    let design = drawing("solar-node", "battery-rack", "battery-rack");
    expect(codes(design)).toContain("node_id");
    design = setProp(design, "solar-node-01", "node_id", "solar-1");
    design = join(design, ["solar-node-01", "s1"], ["battery-rack-01", "com"]);
    expect(codes(design)).toContain("not_bound");
    design = setBinding(design, "battery-rack-01", { solar: "solar-2/bank" });
    expect(codes(design)).toContain("node_other");
    expect(codes(setBinding(design, "battery-rack-01", { solar: "solar-1/bank" }))).not.toContain("node_other");
    expect(codes(setBinding(design, "battery-rack-02", { solar: "solar-2/bank" }))).toContain("duplicate_bind");
  });
});

describe("the document of a solar drawing", () => {
  const full = () => {
    let design = join(drawing("solar-node", "battery-rack"), ["solar-node-01", "s1"], ["battery-rack-01", "com"]);
    design = setBinding(setProp(design, "solar-node-01", "node_id", "solar-1"), "battery-rack-01", { solar: "solar-1/bank" });
    design = updateWire(setWirePoints(design, "wire-01", [{ x: 10, y: 20 }, { x: 30, y: 40 }]), "wire-01", { link: "rs485", label: "a", length_m: 2, section_mm2: 1 });
    return addFrame(design, 0, 0)!.design;
  };

  it("comes back as it was, points of the cables included", () => {
    const design = full(), stored = JSON.parse(JSON.stringify(buildSolarDoc(design))) as unknown;
    expect(parseSolarDoc(stored)).toEqual(design);
    expect(parseSolarDoc({ ...(stored as object), assumptions: { sun_hours: 3.5, "bad key": 1, huge: 1e9, text: "x" } })!.assumptions).toEqual({ sun_hours: 3.5 });
    expect(solarKey(parseSolarDoc(stored)!)).toBe(solarKey(design));
    expect((stored as { schema: string }).schema).toBe(SOLAR_SCHEMA);
  });

  it("drops what it does not know and refuses another designer's document", () => {
    const design = full();
    expect(parseSolarDoc("text")).toBeUndefined();
    expect(parseSolarDoc({ schema: "armor-studio/electrical/1", elements: [], wires: [] })).toBeUndefined();
    expect(applySolarDoc(null, design)).toBe(design);
    const hostile = parseSolarDoc({
      elements: [null, { id: "BAD ID", kind: "server" }, { id: "x", kind: "nothing", x: 0, y: 0 }, { id: "server-01", kind: "server", x: 1e12, y: 0, bind: { solar: "a/b" } }, { id: "server-01", kind: "server", x: 0, y: 0 }],
      wires: [null, { id: "wire-01", from: { element: "server-01", port: "net" }, to: { element: "gone", port: "net" } }, { id: "wire-02", from: 5, to: 6 }],
      frames: [{ id: "frame-01", x: 0, y: 0, w: 5, h: 5 }, { id: "frame-02", x: 0, y: 0, w: 100, h: 100, colour: "toString" }],
    })!;
    expect(hostile.elements).toEqual([{ id: "server-01", kind: "server", x: 100000, y: 0, name: "", props: { manufacturer: "", model: "" } }]);
    expect(hostile.wires).toEqual([]);
    expect(hostile.frames.map(frame => frame.colour)).toEqual(["amber"]);
  });
});

describe("the ties of a solar drawing with the rest", () => {
  const registered = (device: string, kind: "inverter" | "battery", model: string): SolarRegistration => ({ node_id: "solar-1", device, kind, name: `Name ${device}`, model, connection: "rs485", notes: "", created_at: "2000-01-01T00:00:00.000Z" });
  const reporting: SolarDeviceView = { node_id: "solar-1", device: "bank", kind: "battery", received_at: "2000-01-01T00:00:00.000Z", stale: false, registered: registered("bank", "battery", "ant-bms-16s-100a"), reading: { kind: "battery", node_id: "solar-1", device: "bank", timestamp_ms: 1, modules: 1, stack: [] } };
  const loose: SolarDeviceView = { node_id: "solar-2", device: "axpert", kind: "inverter", received_at: "2000-01-01T00:00:00.000Z", stale: true, reading: { kind: "inverter" } as never };

  it("draws the equipment the server knows that the drawing lacks, with its node and data cable, once", () => {
    const known = knownEquipment([reporting, loose], [registered("pylon", "battery", "pylontech-us3000")]);
    expect(known.map(item => item.key)).toEqual(["solar-1/bank", "solar-1/pylon", "solar-2/axpert"]);
    const first = addEquipment(EMPTY_DESIGN, known, { node: "Node" });
    expect(first.added).toBe(3);
    expect(first.design.elements.filter(element => element.kind === "solar-node").map(element => element.props.node_id)).toEqual(["solar-1", "solar-2"]);
    expect(first.design.elements.map(element => element.kind)).toEqual(["solar-node", "battery-bms", "battery-rack", "solar-node", "inverter-hybrid"]);
    expect(first.design.wires).toHaveLength(3);
    expect(first.design.wires[0].link).toBe("rs485");
    expect(missingEquipment(first.design, known)).toEqual([]);
    expect(addEquipment(first.design, known, { node: "Node" }).added).toBe(0);
    expect(codes(first.design)).not.toContain("node_other");
  });

  it("brings the panels drawn on the roofs of the site as one array", () => {
    const item = (id: string, kind: RoofItem["kind"], extra: Partial<RoofItem> = {}): RoofItem => ({ id, kind, buildingId: "b", x: 0, y: 0, width: 1, depth: 1, height: 0.1, rotation: 0, tilt: 0, ...extra });
    const roof = [item("a", "solar", { count: 6, watts: 400 }), item("b", "solar"), item("c", "chimney")];
    expect(roofPanels(roof)).toEqual({ groups: 2, panels: 7, watts: 2400, moduleWp: 400 });
    const added = addRoofArray(EMPTY_DESIGN, roof, "Roof")!;
    expect(added.design.elements[0].props).toMatchObject({ series: 7, strings: 1, module_wp: 400 });
    expect(addRoofArray(EMPTY_DESIGN, [item("c", "chimney")], "Roof")).toBeUndefined();
  });

  it("finds the same node or equipment in the other designers", () => {
    let design = setProp(drawing("solar-node", "battery-rack", "server"), "solar-node-01", "node_id", "solar-1");
    design = setBinding(design, "battery-rack-01", { solar: "solar-1/bank" });
    const electrical = { elements: [{ id: "battery-01", kind: "battery", name: "Bank", props: {}, bind: { solar: "solar-1/bank" }, x: 0, y: 0 }, { id: "node-01", kind: "node", name: "", props: { node_id: "solar-1" }, x: 0, y: 0 }], wires: [], frames: [] } as ElectricalDesign;
    const network = { elements: [{ id: "armor-node-01", kind: "armor-node", name: "Gateway", props: { node_id: "solar-1" }, x: 0, y: 0 }], wires: [], frames: [] } as unknown as NetworkDesign;
    expect(crossReferences(design.elements[0], { electrical, network })).toEqual([{ view: "electricalDesigner", names: ["node-01"] }, { view: "networkDesigner", names: ["Gateway"] }]);
    expect(crossReferences(design.elements[1], { electrical, network })).toEqual([{ view: "electricalDesigner", names: ["Bank", "node-01"] }, { view: "networkDesigner", names: ["Gateway"] }]);
    expect(crossReferences(design.elements[2], { electrical, network })).toEqual([]);
    expect(crossReferences(design.elements[0], {})).toEqual([]);
  });

  it("says what the server knows of an element: its reading, its node and its open alarms", () => {
    let design = setProp(drawing("solar-node", "battery-rack", "solar-screen"), "solar-node-01", "node_id", "solar-1");
    design = setBinding(design, "battery-rack-01", { solar: "solar-1/bank" });
    design = setProp(design, "solar-screen-01", "node_id", "screen-1");
    const data = {
      devices: [reporting], waiting: [], health: [{ node_id: "screen-1", family: "hmi", stale: true }],
      alarms: [{ source: { type: "solar", id: "solar-1/bank" }, code: "solar_low" }, { source: { type: "node", id: "solar-1" }, code: "node_offline" }, { source: { type: "solar", id: "solar-1/bank" }, code: "old", cleared_at: "2000-01-01T00:00:00.000Z" }],
    };
    const [node, battery, screen] = design.elements.map(element => liveOf(element, data));
    expect(node).toMatchObject({ type: "node", seen: true, stale: false, reads: 1 });
    expect(node!.alarms.map(alarm => alarm.code)).toEqual(["solar_low", "node_offline"]);
    expect(battery).toMatchObject({ type: "equipment", declared: true });
    expect(battery!.alarms.map(alarm => alarm.code)).toEqual(["solar_low"]);
    expect(screen).toMatchObject({ type: "node", seen: true, stale: true, reads: 0 });
    expect(liveOf(drawing("server").elements[0], data)).toBeUndefined();
    expect(liveOf(drawing("solar-node").elements[0], data)).toBeUndefined();
    expect(liveOf(drawing("battery-rack").elements[0], data)).toBeUndefined();
  });
});

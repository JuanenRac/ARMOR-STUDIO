// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CASE_PATH, PHASE_TRANSITIONS, QUESTION_ANSWERS, SERVICE_CASES, answersFor, brandId, brandSendable, chainEffect, checkRemoval, classifyScan, decodeBatteryCode, decodeSlotCode, durationText,
  encodeBatteryCode, encodeSlotCode, expectedStep, freeAddresses, groupsFrom, isOpen, isOverdue, isSyntheticSerial, masterOf, moduleBySerial, moveInReady, newBatteryReady, nextSteps, pendingMoves, progressOf, putsIn, searchBook, serialSendable, type ServiceGroup,
} from "./batteryServiceModel";

const required = process.env.ARMOR_REQUIRE_SIBLINGS === "1";
const sibling = (...parts: string[]) => path.join(process.cwd(), "..", ...parts);

// The same vectors the screen of the solar node tests its encoder and decoder with (ARMOR-NODE-SOLAR-HMI tests/battery_code_vectors.json).
const ENCODE = [
  { brand: "pylontech", serial: "PPTBH02012345678", code: "ARMOR-BAT:pylontech:PPTBH02012345678" },
  { brand: "pylontech", serial: "K221E20C3-0042_x", code: "ARMOR-BAT:pylontech:K221E20C3-0042_x" },
  { brand: "pylontech", serial: "AB:CD", code: "ARMOR-BAT:pylontech:AB%3ACD" },
  { brand: "pylontech", serial: "100%", code: "ARMOR-BAT:pylontech:100%25" },
  { brand: "turbo-energy", serial: "SN 001 A", code: "ARMOR-BAT:turbo-energy:SN%20001%20A" },
  { brand: "a:b", serial: "x", code: "ARMOR-BAT:a%3Ab:x" },
  { brand: "jk", serial: "Ñandú-7", code: "ARMOR-BAT:jk:%C3%91and%C3%BA-7" },
  { brand: "jk", serial: "日本", code: "ARMOR-BAT:jk:%E6%97%A5%E6%9C%AC" },
  { brand: "jk", serial: "😀", code: "ARMOR-BAT:jk:%F0%9F%98%80" },
  { brand: "daly", serial: "tab\there", code: "ARMOR-BAT:daly:tab%09here" },
  { brand: "daly", serial: "del\u007f~!", code: "ARMOR-BAT:daly:del%7F~!" },
  { brand: "unknown", serial: "%3A", code: "ARMOR-BAT:unknown:%253A" },
];
const DECODE = [
  { code: "ARMOR-BAT:pylontech:ab%3acd", brand: "pylontech", serial: "ab:cd" },
  { code: "ARMOR-BAT:pylontech:%c3%a9", brand: "pylontech", serial: "é" },
];
const REJECT = ["", "ARMOR-BAT:", "ARMOR-BAT:pylontech", "ARMOR-BAT::123", "ARMOR-BAT:pylontech:", "ARMOR-BAT:a:b:c", "armor-bat:pylontech:1", "XARMOR-BAT:a:b", "ARMOR-BAT:pylontech:12%", "ARMOR-BAT:pylontech:12%4",
  "ARMOR-BAT:pylontech:12%G0", "ARMOR-BAT:pylontech:a b", "ARMOR-BAT:pylon tech:1", "ARMOR-BAT:pylontech:é", "ARMOR-BAT:pylontech:tab\there", "ARMOR-BAT:pylontech:%C3", `ARMOR-BAT:pylontech:${"a".repeat(65)}`];

describe("the sticker of a battery", () => {
  it("is written and read back the same way as the screen of the node does", () => {
    for (const row of ENCODE) {
      expect(encodeBatteryCode(row.brand, row.serial), row.code).toBe(row.code);
      expect(decodeBatteryCode(row.code), row.code).toEqual({ brand: row.brand, serial: row.serial });
    }
    for (const row of DECODE) expect(decodeBatteryCode(row.code)).toEqual({ brand: row.brand, serial: row.serial });
  });
  it("refuses what is not a battery sticker, a broken %XX, a raw byte that should be escaped and a field that is too long", () => {
    for (const text of REJECT) expect(decodeBatteryCode(text), JSON.stringify(text)).toBeNull();
    expect(encodeBatteryCode("", "x")).toBeNull();
    expect(encodeBatteryCode("jk", "")).toBeNull();
    expect(encodeBatteryCode("jk", "a".repeat(65))).toBeNull();
    expect(decodeBatteryCode(`ARMOR-BAT:jk:${"a".repeat(64)}`)?.serial).toHaveLength(64);
  });
  it("names the brand as the server does", () => {
    expect(brandId("Pylontech")).toBe("pylontech");
    expect(brandId("Deye / Sol-Ark")).toBe("deye-sol-ark");
    expect(brandId("  Turbo Energy ")).toBe("turbo-energy");
    expect(brandId("")).toBe("unknown");
    expect(brandId(undefined)).toBe("unknown");
    expect(brandId("É--")).toBe("unknown");
  });
  it("is the same file as the one the screen of the node tests with, when that repository is next to this one", () => {
    const file = sibling("ARMOR-NODE-SOLAR-HMI", "tests", "battery_code_vectors.json");
    // The workflow of the family fetches the shared contract, not the screen of the node: the comparison runs where that repository is next to this one and is left out elsewhere.
    if (!fs.existsSync(file)) return;
    const vectors = JSON.parse(fs.readFileSync(file, "utf8")) as { encode: typeof ENCODE; decode: typeof DECODE; reject: string[]; brand_id: Array<{ maker: string; brand: string }> };
    expect(vectors.encode).toEqual(ENCODE);
    for (const row of vectors.decode) expect(decodeBatteryCode(row.code)).toEqual({ brand: row.brand, serial: row.serial });
    for (const text of vectors.reject) expect(decodeBatteryCode(text), JSON.stringify(text)).toBeNull();
    for (const row of vectors.brand_id) expect(brandId(row.maker)).toBe(row.brand);
  });
});

describe("the sticker of a slot", () => {
  it("is written and read back (the example of the shared contract)", () => {
    expect(encodeSlotCode("solar-1", "battery-1", 4)).toBe("ARMOR-SLOT:solar-1:battery-1:4");
    for (const [node, device, position] of [["solar-1", "battery-1", 1], ["n", "b_2", 16]] as const) expect(decodeSlotCode(encodeSlotCode(node, device, position)!)).toEqual({ node, device, position });
  });
  it("refuses what the shared contract refuses", () => {
    for (const text of ["", "ARMOR-BAT:pylontech:PPT1", "ARMOR-SLOT:", "ARMOR-SLOT:solar-1:battery-1", "ARMOR-SLOT:solar-1:battery-1:0", "ARMOR-SLOT:solar-1:battery-1:17", "ARMOR-SLOT:solar-1:battery-1:04",
      "ARMOR-SLOT:solar-1:battery-1:4:5", "ARMOR-SLOT:Solar-1:battery-1:4", "ARMOR-SLOT:solar-1:battery-1:-1", "ARMOR-SLOT:solar-1:battery-1:٤", "armor-slot:solar-1:battery-1:4", " ARMOR-SLOT:solar-1:battery-1:4"]) {
      expect(decodeSlotCode(text), JSON.stringify(text)).toBeNull();
    }
    for (const [node, device, position] of [["", "b", 1], ["a:b", "b", 1], ["a", "B", 1], ["a", "b", 0], ["a", "b", 1.5], ["a", "b", 17]] as const) expect(encodeSlotCode(node, device, position)).toBeNull();
  });
  it("is not taken for a battery sticker, and the other way round", () => {
    expect(classifyScan("ARMOR-SLOT:solar-1:battery-1:4")).toEqual({ kind: "slot", node: "solar-1", device: "battery-1", position: 4 });
    expect(classifyScan("ARMOR-BAT:pylontech:PPT1")).toEqual({ kind: "battery", brand: "pylontech", serial: "PPT1" });
    expect(classifyScan("https://example.com")).toEqual({ kind: "other" });
    expect(decodeBatteryCode("ARMOR-SLOT:solar-1:battery-1:4")).toBeNull();
  });
});

describe("the phases", () => {
  it("are the table of the shared contract, when that repository is next to this one", () => {
    const file = sibling("ARMOR-COMMON", "src", "armor_common", "service_phases.json");
    if (!fs.existsSync(file)) { expect(required, "ARMOR-COMMON must be next to this repository when ARMOR_REQUIRE_SIBLINGS is set").toBe(false); return; }
    const table = JSON.parse(fs.readFileSync(file, "utf8")) as { transitions: Record<string, string[]>; cases: Record<string, { path: string[] }>; questions: Record<string, { answers: string[] }> };
    expect(PHASE_TRANSITIONS).toEqual(table.transitions);
    for (const name of SERVICE_CASES) expect(CASE_PATH[name]).toEqual(table.cases[name].path);
    for (const [question, row] of Object.entries(table.questions)) expect(QUESTION_ANSWERS[question as keyof typeof QUESTION_ANSWERS]).toEqual(row.answers);
    expect(Object.keys(table.cases).sort()).toEqual([...SERVICE_CASES].sort());
  });
  it("let every case walk its path one allowed move at a time", () => {
    for (const name of SERVICE_CASES) {
      const path_ = CASE_PATH[name];
      for (let index = 0; index < path_.length - 1; index += 1) expect(PHASE_TRANSITIONS[path_[index]], `${name}: ${path_[index]} -> ${path_[index + 1]}`).toContain(path_[index + 1]);
    }
  });
  it("offer only step orders, and say which step a case takes next", () => {
    expect(nextSteps("preparing")).toEqual(["group_off"]);
    expect(nextSteps("removed")).toEqual(["rewired", "group_on"]);
    expect(nextSteps("verifying")).toEqual(["group_off"]);
    expect(nextSteps("closed")).toEqual([]);
    expect(expectedStep({ case: "short", phase: "removed" })).toBe("group_on");
    expect(expectedStep({ case: "long", phase: "removed" })).toBe("rewired");
    expect(expectedStep({ case: "short", phase: "group_on" })).toBe("verifying");
    expect(expectedStep({ case: "swap", phase: "awaiting_answer" })).toBeUndefined();
    expect(expectedStep({ case: "short", phase: "closed" })).toBeUndefined();
    expect(expectedStep({ case: "short", phase: "verifying" })).toBeUndefined();
  });
  it("show the progress of a case and which questions take which answers", () => {
    expect(progressOf({ case: "short", phase: "preparing" })).toEqual({ index: 0, total: 6 });
    expect(progressOf({ case: "swap", phase: "awaiting_answer" })).toEqual({ index: 5, total: 7 });
    expect(answersFor("none")).toEqual([]);
    expect(answersFor("serial_new")).toContain("new_battery");
    expect(answersFor("overdue")).toEqual(["keep_waiting", "leave_retired"]);
    expect(isOpen({ phase: "closed" })).toBe(false);
    expect(isOpen({ phase: "awaiting_answer" })).toBe(true);
  });
  it("tell the time and when it is up", () => {
    expect(durationText(45)).toBe("45 s");
    expect(durationText(12 * 60)).toBe("12 min");
    expect(durationText(3900)).toBe("1 h 05 min");
    expect(durationText(2 * 86400 + 3 * 3600)).toBe("2 d 3 h");
    expect(isOverdue({ overdue: false, elapsed_s: 100, expected_s: 60 })).toBe(true);
    expect(isOverdue({ overdue: false, elapsed_s: 10, expected_s: 60 })).toBe(false);
    expect(isOverdue({ overdue: true, elapsed_s: 10 })).toBe(true);
  });
});

const group = (count: number): ServiceGroup => ({
  node: "solar-1", device: "battery-1", name: "Bank", brand: "pylontech", example: false,
  modules: Array.from({ length: count }, (_, index) => ({ n: index + 1, serial: `PPT${index + 1}`, present: true })),
});

describe("what taking a module out does to the group", () => {
  it("tells the cut of the chain: out of 8, taking the 4th leaves 4 to 8 unread, and a bridge is possible", () => {
    const effect = chainEffect(group(8), 4, "short");
    expect(effect).toMatchObject({ blindFrom: 4, blindTo: 8, blindCount: 5 });
    expect(effect.warnings).toEqual(["current_flowing", "power_cycle_required", "chain_cut", "bridge_possible", "voltage_check_needed"]);
  });
  it("has no cut for the last one, and takes the whole group with the master", () => {
    expect(chainEffect(group(8), 8, "short").blindFrom).toBeUndefined();
    expect(chainEffect(group(8), 8, "short").warnings).not.toContain("chain_cut");
    const master = chainEffect(group(8), 1, "swap");
    expect(master.warnings).toContain("master_removal");
    expect(master.warnings).not.toContain("bridge_possible");
    expect(master).toMatchObject({ blindFrom: 1, blindCount: 8 });
  });
  it("adds a battery without cutting anything", () => {
    const effect = chainEffect(group(8), 9, "add");
    expect(effect.blindFrom).toBeUndefined();
    expect(effect.warnings).toEqual(["current_flowing", "power_cycle_required", "voltage_check_needed"]);
  });
  it("finds the master and a module by serial, ignoring case", () => {
    expect(masterOf(group(3))).toBe(1);
    expect(moduleBySerial(group(3), "ppt2")?.n).toBe(2);
    expect(moduleBySerial(group(3), "nope")).toBeUndefined();
  });
});

describe("the check of the two stickers when a battery is taken out", () => {
  const chosen = { node: "solar-1", device: "battery-1", position: 4, serial: "PPT4", brand: "pylontech" };
  it("passes when both match", () => {
    expect(checkRemoval(chosen, { node: "solar-1", device: "battery-1", position: 4 }, { brand: "pylontech", serial: "ppt4" })).toEqual([]);
  });
  it("tells a slot of another group or position and a battery of another serial or make, and never blocks", () => {
    expect(checkRemoval(chosen, { node: "solar-2", device: "battery-1", position: 4 })).toEqual(["slot_other_group"]);
    expect(checkRemoval(chosen, { node: "solar-1", device: "battery-1", position: 5 })).toEqual(["slot_other_position"]);
    expect(checkRemoval(chosen, undefined, { brand: "pylontech", serial: "PPT9" })).toEqual(["battery_other_serial"]);
    expect(checkRemoval({ ...chosen, serial: undefined }, undefined, { brand: "jk", serial: "X" })).toEqual(["battery_other_brand"]);
    expect(checkRemoval(chosen)).toEqual([]);
  });
});

describe("registering a new battery", () => {
  it("needs the sticker of a battery that is not already in the group", () => {
    expect(newBatteryReady(undefined, [])).toEqual({ ok: false, reason: "no_scan" });
    expect(newBatteryReady({ kind: "slot", node: "a", device: "b", position: 1 }, [])).toEqual({ ok: false, reason: "not_battery" });
    expect(newBatteryReady({ kind: "other" }, [])).toEqual({ ok: false, reason: "not_battery" });
    expect(newBatteryReady({ kind: "battery", brand: "pylontech", serial: "PPT4" }, ["ppt4"])).toEqual({ ok: false, reason: "already_in_group" });
    expect(newBatteryReady({ kind: "battery", brand: "pylontech", serial: "PPT9" }, ["PPT4"])).toEqual({ ok: true, serial: "PPT9" });
  });
  it("checks that what the sticker says can be put in an order", () => {
    expect(serialSendable("PPTBH02012345678")).toBe(true);
    expect(serialSendable("AB:CD")).toBe(false);
    expect(serialSendable("a".repeat(25))).toBe(false);
    expect(brandSendable("pylontech")).toBe(true);
    expect(brandSendable("Pylontech")).toBe(false);
  });
});

describe("the groups and the book", () => {
  it("lists the battery groups with their modules in the order of the chain, and leaves the inverters out", () => {
    const view = (device: string, kind: "battery" | "inverter", stack?: unknown[]) => ({ node_id: "solar-1", device, kind, example: false, registered: undefined, reading: { kind, node_id: "solar-1", device, manufacturer: "Pylontech", stack } });
    const groups = groupsFrom([
      view("inverter-1", "inverter"),
      view("battery-1", "battery", [{ n: 2, present: true, serial: "B" }, { n: 1, present: true, serial: "A", voltage_v: 51.2 }, { n: 3, present: false, absent: true }]),
    ] as never);
    expect(groups).toHaveLength(1);
    expect(groups[0].brand).toBe("pylontech");
    expect(groups[0].modules.map(module => [module.n, module.serial, module.present])).toEqual([[1, "A", true], [2, "B", true], [3, undefined, false]]);
  });
  it("searches by serial, make, place or state", () => {
    const book = [
      { serial: "PPT1", brand: "pylontech", status: "installed", node: "solar-1", device: "battery-1" },
      { serial: "PPT2", brand: "pylontech", status: "retired" },
      { serial: "K9", brand: "jk", status: "in_service" },
    ];
    expect(searchBook(book, "")).toHaveLength(3);
    expect(searchBook(book, "ppt retired").map(entry => entry.serial)).toEqual(["PPT2"]);
    expect(searchBook(book, "battery-1").map(entry => entry.serial)).toEqual(["PPT1"]);
    expect(searchBook(book, "zzz")).toEqual([]);
  });
});

describe("moving a battery between groups", () => {
  const group: ServiceGroup = { node: "solar-1", device: "battery-1", name: "battery-1", brand: "pylontech", example: false, modules: [1, 2, 3, 4].map(n => ({ n, serial: `P${n}`, present: true })) };
  it("takes a battery out like a long stop and puts one in like an addition", () => {
    expect(putsIn("move_in")).toBe(true);
    expect(putsIn("add")).toBe(true);
    expect(putsIn("move_out")).toBe(false);
    expect(chainEffect(group, 2, "move_out").blindFrom).toBe(2);
    expect(chainEffect(group, 2, "move_out").warnings).toContain("chain_cut");
    expect(chainEffect(group, 2, "move_in").blindFrom).toBeUndefined();
    expect(chainEffect(group, 1, "move_out").warnings).toContain("master_removal");
  });
  it("lists the batteries on the way with the session that took each one out, and no other", () => {
    const OUT = "00112233445566ff";
    const book = [
      { serial: "P2", brand: "pylontech", status: "in_transit", events: [{ kind: "service_end", reason: "moved_out", session_id: "ffffffffffffffff", node: "a", device: "b" }, { kind: "service_end", reason: "moved_out", session_id: OUT, node: "solar-1", device: "battery-1" }] },
      { serial: "P3", status: "installed", events: [{ kind: "service_end", reason: "moved_out", session_id: OUT }] },
      { serial: "P4", status: "in_transit", events: [{ kind: "service_end", reason: "moved_out", session_id: "not-a-session" }] },
      { serial: "SYN-9", status: "in_transit", events: [{ kind: "service_end", reason: "moved_out", session_id: OUT }] },
    ];
    expect(pendingMoves(book)).toEqual([
      { serial: "P2", brand: "pylontech", synthetic: false, fromNode: "solar-1", fromDevice: "battery-1", outSession: OUT },
      { serial: "SYN-9", brand: undefined, synthetic: true, fromNode: undefined, fromDevice: undefined, outSession: OUT },
    ]);
    expect(pendingMoves(null)).toEqual([]);
  });
  it("offers the addresses after the last module first, then the free ones before it", () => {
    expect(freeAddresses({ modules: [1, 2, 4].map(n => ({ n, present: true })) })).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 3]);
    expect(freeAddresses({ modules: [] })).toHaveLength(16);
  });
  it("lets a battery in only when its own sticker was read", () => {
    const move = { serial: "PPT4" };
    expect(moveInReady(move, undefined)).toEqual({ ok: false, reason: "no_scan" });
    expect(moveInReady(move, { kind: "other" })).toEqual({ ok: false, reason: "not_battery" });
    expect(moveInReady(move, { kind: "battery", brand: "pylontech", serial: "PPT9" })).toEqual({ ok: false, reason: "other_battery" });
    expect(moveInReady(move, { kind: "battery", brand: "pylontech", serial: "ppt4" })).toEqual({ ok: true });
  });
  it("knows a made-up key by its reserved prefix", () => {
    expect(isSyntheticSerial("SYN-7K2")).toBe(true);
    expect(isSyntheticSerial("PPT1")).toBe(false);
    expect(isSyntheticSerial(undefined)).toBe(false);
  });
});

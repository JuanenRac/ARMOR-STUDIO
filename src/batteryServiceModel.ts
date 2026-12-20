/**
 * The battery service mode as the console needs it: the order of the phases (the same table the node and the server follow), the two codes of the stickers (the one on a battery and
 * the one on the slot of a group), what the person is warned of before taking a module away, which groups and modules can be chosen, and what the node's questions allow answering.
 * Pure: tested on a computer. Nothing here talks to a battery.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { SolarBatteryReading, SolarDeviceView } from "./solarModel";
import type { ServiceSessionLive } from "./api/batteryService";

export type ServiceCase = "short" | "long" | "swap" | "add" | "move_out" | "move_in";
export type ServicePhase = "preparing" | "group_off" | "removed" | "rewired" | "group_on" | "verifying" | "awaiting_answer" | "closed" | "cancelled";
export type ServiceQuestion = "overdue" | "serial_new" | "serial_missing" | "count_mismatch" | "voltage_mismatch" | "cable_check" | "serial_conflict";
export type ServiceAnswer = "keep_waiting" | "leave_retired" | "new_battery" | "missing_battery" | "accept_voltage" | "check_cable";
export type StepTarget = "group_off" | "removed" | "rewired" | "group_on" | "verifying";

export const SERVICE_CASES: readonly ServiceCase[] = ["short", "long", "swap", "add", "move_out", "move_in"];
/** The cases of moving one battery to another group or node: two sessions tied by `link_session_id`, for an administrator only. */
export const MOVE_CASES: readonly ServiceCase[] = ["move_out", "move_in"];
export const isMoveCase = (value: string): boolean => (MOVE_CASES as readonly string[]).includes(value);
/** The phases the person moves the session to with a step order (the others are reached by the node, by closing or by cancelling). */
export const STEP_TARGETS: readonly StepTarget[] = ["group_off", "removed", "rewired", "group_on", "verifying"];

/** The table of the phases of ARMOR-COMMON (service_phases.json): which phase may follow which, the path of each case and what each question may be answered with. */
export const PHASE_TRANSITIONS: Record<ServicePhase, readonly ServicePhase[]> = {
  preparing: ["group_off", "cancelled"],
  group_off: ["removed", "cancelled"],
  removed: ["rewired", "group_on", "cancelled"],
  rewired: ["removed", "group_on", "cancelled"],
  group_on: ["verifying", "cancelled"],
  verifying: ["closed", "awaiting_answer", "group_off", "cancelled"],
  awaiting_answer: ["verifying", "closed", "group_off", "cancelled"],
  closed: [],
  cancelled: [],
};
export const CASE_PATH: Record<ServiceCase, readonly ServicePhase[]> = {
  short: ["preparing", "group_off", "removed", "group_on", "verifying", "closed"],
  long: ["preparing", "group_off", "removed", "rewired", "group_on", "verifying", "closed"],
  swap: ["preparing", "group_off", "removed", "group_on", "verifying", "awaiting_answer", "verifying", "closed"],
  add: ["preparing", "group_off", "removed", "group_on", "verifying", "awaiting_answer", "verifying", "closed"],
  move_out: ["preparing", "group_off", "removed", "rewired", "group_on", "verifying", "closed"],
  move_in: ["preparing", "group_off", "removed", "group_on", "verifying", "closed"],
};
export const QUESTION_ANSWERS: Record<ServiceQuestion, readonly ServiceAnswer[]> = {
  overdue: ["keep_waiting", "leave_retired"],
  serial_new: ["new_battery", "missing_battery", "check_cable"],
  serial_missing: ["missing_battery", "check_cable"],
  count_mismatch: ["missing_battery", "check_cable"],
  voltage_mismatch: ["accept_voltage", "check_cable"],
  cable_check: ["check_cable", "missing_battery"],
  serial_conflict: ["check_cable"],
};

export const isOpen = (session: Pick<ServiceSessionLive, "phase">): boolean => session.phase !== "closed" && session.phase !== "cancelled";
export const isStepTarget = (phase: string): phase is StepTarget => (STEP_TARGETS as readonly string[]).includes(phase);

/** The phases a step order may move an open session to from where it is (a step is refused by the node otherwise). */
export function nextSteps(phase: ServicePhase): StepTarget[] {
  return PHASE_TRANSITIONS[phase].filter(isStepTarget);
}

/** The step the case normally takes next; undefined where the node moves by itself (verifying, awaiting an answer) or the session is over. */
export function expectedStep(session: Pick<ServiceSessionLive, "case" | "phase">): StepTarget | undefined {
  if (!isOpen(session) || session.phase === "awaiting_answer") return undefined;
  const path = CASE_PATH[session.case];
  const next = path[path.indexOf(session.phase) + 1];
  return next && isStepTarget(next) && PHASE_TRANSITIONS[session.phase].includes(next) ? next : undefined;
}

/** The place of the phase in the path of its case, for the progress bar: [done, total] counting only the phases a person goes through. */
export function progressOf(session: Pick<ServiceSessionLive, "case" | "phase">): { index: number; total: number } {
  const path = [...new Set(CASE_PATH[session.case])];
  const index = session.phase === "cancelled" ? 0 : path.indexOf(session.phase === "awaiting_answer" ? "awaiting_answer" : session.phase);
  return { index: Math.max(0, index), total: path.length };
}

/** The answers the question being asked allows. */
export function answersFor(question: ServiceSessionLive["question"]): readonly ServiceAnswer[] {
  return question === "none" ? [] : QUESTION_ANSWERS[question];
}

/** Seconds as "1 h 05 min" / "12 min" / "45 s". */
export function durationText(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60), days = Math.floor(hours / 24);
  return days >= 1 ? `${days} d ${hours % 24} h` : `${hours} h ${String(minutes % 60).padStart(2, "0")} min`;
}

// ---- the two stickers ----------------------------------------------------------------------------------------------------------------

export const BATTERY_PREFIX = "ARMOR-BAT:";
export const SLOT_PREFIX = "ARMOR-SLOT:";
const MAX_FIELD = 64;   // bytes of the brand or of the serial once written back
const NAME = /^[a-z0-9_-]+$/;   // the node and the group, as in ARMOR-COMMON
const HEX = "0123456789ABCDEF";

const plain = (byte: number): boolean => byte > 0x20 && byte < 0x7f && byte !== 0x3a && byte !== 0x25;
function escapeField(field: string): string {
  let out = "";
  for (const byte of new TextEncoder().encode(field)) out += plain(byte) ? String.fromCharCode(byte) : `%${HEX[byte >> 4]}${HEX[byte & 15]}`;
  return out;
}
function unescapeField(field: string): string | null {
  if (field.length === 0) return null;
  const bytes: number[] = [];
  for (let at = 0; at < field.length; at += 1) {
    const code = field.charCodeAt(at);
    if (field[at] === "%") {
      const pair = field.slice(at + 1, at + 3);
      if (!/^[0-9A-Fa-f]{2}$/.test(pair)) return null;
      bytes.push(parseInt(pair, 16));
      at += 2;
    } else if (code < 0x80 && plain(code)) bytes.push(code);
    else return null;
    if (bytes.length > MAX_FIELD) return null;
  }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes)); } catch { return null; }
}

/** The brand as the server names it: lowercase letters and digits, any other run a single "-", none at the ends; "unknown" when nothing is left. */
export function brandId(maker: string | undefined): string {
  const id = (maker ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return id || "unknown";
}

/** The text of the sticker of a battery: ARMOR-BAT:<brand>:<serial>; null when either field is empty or too long to be read back. */
export function encodeBatteryCode(brand: string, serial: string): string | null {
  const size = (text: string) => new TextEncoder().encode(text).length;
  if (!brand || !serial || size(brand) > MAX_FIELD || size(serial) > MAX_FIELD) return null;
  return `${BATTERY_PREFIX}${escapeField(brand)}:${escapeField(serial)}`;
}
/** The brand and the serial of a scanned battery sticker; null for anything else. */
export function decodeBatteryCode(text: string): { brand: string; serial: string } | null {
  if (typeof text !== "string" || text.length <= BATTERY_PREFIX.length || !text.startsWith(BATTERY_PREFIX)) return null;
  const parts = text.slice(BATTERY_PREFIX.length).split(":");
  if (parts.length !== 2) return null;
  const brand = unescapeField(parts[0]), serial = unescapeField(parts[1]);
  return brand === null || serial === null ? null : { brand, serial };
}

export type SlotRef = { node: string; device: string; position: number };
/** The text of the sticker of a slot: ARMOR-SLOT:<node>:<group>:<position>; null when a field is not what the contract allows. */
export function encodeSlotCode(node: string, device: string, position: number): string | null {
  if (!NAME.test(node) || !NAME.test(device) || !Number.isInteger(position) || position < 1 || position > 16) return null;
  return `${SLOT_PREFIX}${node}:${device}:${position}`;
}
/** The node, group and position of a scanned slot sticker; null for anything else (a leading zero, another case, a fourth colon, a position outside 1 to 16). */
export function decodeSlotCode(text: string): SlotRef | null {
  if (typeof text !== "string" || !text.startsWith(SLOT_PREFIX)) return null;
  const parts = text.slice(SLOT_PREFIX.length).split(":");
  if (parts.length !== 3 || !/^[0-9]+$/.test(parts[2]) || parts[2] !== String(Number(parts[2]))) return null;
  const position = Number(parts[2]);
  return encodeSlotCode(parts[0], parts[1], position) === text ? { node: parts[0], device: parts[1], position } : null;
}

export type Scanned = { kind: "battery"; brand: string; serial: string } | { kind: "slot" } & SlotRef | { kind: "other" };
/** Which sticker a scanned text is. */
export function classifyScan(text: string): Scanned {
  const battery = decodeBatteryCode(text);
  if (battery) return { kind: "battery", ...battery };
  const slot = decodeSlotCode(text);
  return slot ? { kind: "slot", ...slot } : { kind: "other" };
}

// ---- the groups and the modules to choose from ---------------------------------------------------------------------------------------

export type ServiceModule = { n: number; serial?: string; present: boolean; voltage_v?: number };
export type ServiceGroup = { node: string; device: string; name: string; brand: string; modules: ServiceModule[]; example: boolean };

/** The battery groups the nodes report (a group = one port of a node), with their modules in the order of the chain. */
export function groupsFrom(devices: readonly Pick<SolarDeviceView, "node_id" | "device" | "kind" | "reading" | "example" | "registered">[]): ServiceGroup[] {
  const groups: ServiceGroup[] = [];
  for (const view of devices) {
    if (view.kind !== "battery") continue;
    const reading = view.reading as SolarBatteryReading;
    const modules = [...(reading.stack ?? [])].sort((a, b) => a.n - b.n).map(module => ({ n: module.n, serial: module.serial || undefined, present: module.present && !module.absent, voltage_v: module.voltage_v }));
    groups.push({ node: view.node_id, device: view.device, name: view.registered?.name ?? view.device, brand: brandId(reading.manufacturer), modules, example: view.example === true });
  }
  return groups.sort((a, b) => `${a.node}/${a.device}`.localeCompare(`${b.node}/${b.device}`));
}

/** The module of a group that carries a serial number (ignoring case, as the sticker may be printed in either). */
export function moduleBySerial(group: ServiceGroup, serial: string): ServiceModule | undefined {
  return group.modules.find(module => module.serial !== undefined && module.serial.toLowerCase() === serial.toLowerCase());
}

/** The master of a group is the first of its chain. */
export const masterOf = (group: ServiceGroup): number | undefined => group.modules[0]?.n;

// ---- what the person is told before a module is taken away -------------------------------------------------------------------------------

export type ServiceWarning = "current_flowing" | "master_removal" | "chain_cut" | "power_cycle_required" | "bridge_possible" | "voltage_check_needed";
export type ChainEffect = { warnings: ServiceWarning[]; blindFrom?: number; blindTo?: number; blindCount: number };

/** What taking the module at `position` away does to the group: always the current and the switching off and on; the master takes the whole group's communication with it; a module in the
 *  middle or at the start cuts the chain from it to the last one (and a bridge of the communication cable can close the gap); a module that is put back needs its voltage checked. */
export function chainEffect(group: ServiceGroup, position: number, case_: ServiceCase): ChainEffect {
  const warnings: ServiceWarning[] = ["current_flowing", "power_cycle_required"];
  const last = group.modules[group.modules.length - 1]?.n ?? position;
  const master = masterOf(group) === position;
  if (!putsIn(case_) && master) warnings.push("master_removal");
  const blindFrom = putsIn(case_) ? undefined : master ? group.modules[0]?.n : position < last ? position : undefined;
  if (blindFrom !== undefined && !master) warnings.push("chain_cut");
  if (!putsIn(case_) && !master && position < last) warnings.push("bridge_possible");
  warnings.push("voltage_check_needed");   // a module that goes back, or a new one, is joined in parallel: its voltage has to be close to the group's
  const blindCount = blindFrom === undefined ? 0 : group.modules.filter(module => module.n >= blindFrom).length;
  return { warnings, blindFrom, blindTo: blindFrom === undefined ? undefined : last, blindCount };
}

export type RemovalProblem = "slot_other_group" | "slot_other_position" | "battery_other_serial" | "battery_other_brand";
/** Does what was scanned on the slot and on the battery match what the person chose? Nothing blocks: a mismatch is told, because stickers can be wrong or missing. */
export function checkRemoval(chosen: { node: string; device: string; position: number; serial?: string; brand?: string }, slot?: SlotRef, battery?: { brand: string; serial: string }): RemovalProblem[] {
  const problems: RemovalProblem[] = [];
  if (slot && (slot.node !== chosen.node || slot.device !== chosen.device)) problems.push("slot_other_group");
  else if (slot && slot.position !== chosen.position) problems.push("slot_other_position");
  if (battery && chosen.serial && battery.serial.toLowerCase() !== chosen.serial.toLowerCase()) problems.push("battery_other_serial");
  else if (battery && chosen.brand && chosen.brand !== "unknown" && battery.brand.toLowerCase() !== chosen.brand.toLowerCase()) problems.push("battery_other_brand");
  return problems;
}

/** Can the new battery be registered with what was scanned? The owner asked that the answer alone is not enough: the sticker has to be read. */
export function newBatteryReady(scanned: Scanned | undefined, current: readonly string[]): { ok: boolean; serial?: string; reason?: "no_scan" | "not_battery" | "already_in_group" } {
  if (!scanned) return { ok: false, reason: "no_scan" };
  if (scanned.kind !== "battery") return { ok: false, reason: "not_battery" };
  if (current.some(serial => serial.toLowerCase() === scanned.serial.toLowerCase())) return { ok: false, reason: "already_in_group" };
  return { ok: true, serial: scanned.serial };
}

/** Is a reading at or beyond what the node was told to wait? (the node says `overdue`; this is for a session whose state is a little old). */
export const isOverdue = (session: Pick<ServiceSessionLive, "overdue" | "expected_s" | "elapsed_s">): boolean => session.overdue || (session.expected_s !== undefined && session.expected_s > 0 && session.elapsed_s > session.expected_s);

/** Search the book of batteries by serial, brand, model, place or status. */
export function searchBook<T extends { serial: string; brand?: string; model?: string; node?: string; device?: string; status: string }>(book: readonly T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...book];
  return book.filter(entry => { const hay = [entry.serial, entry.brand, entry.model, entry.node, entry.device, entry.status].filter(Boolean).join(" ").toLowerCase(); return words.every(word => hay.includes(word)); });
}

/** What the contract accepts as the serial and the brand of an order: a sticker whose text does not fit cannot be put in an order (the person is told, not silently changed). */
export const SERIAL_PATTERN = /^[A-Za-z0-9_-]{1,24}$/;
export const BRAND_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
export const MAX_EXPECTED_MINUTES = 43200;
export const serialSendable = (serial: string): boolean => SERIAL_PATTERN.test(serial);
export const brandSendable = (brand: string): boolean => BRAND_PATTERN.test(brand);

// ---- a move: two linked sessions ---------------------------------------------------------------------------------------------------------

/** A case that puts a battery into a place where none was (no module is taken away from the group): an addition and the second half of a move. */
export const putsIn = (case_: ServiceCase): boolean => case_ === "add" || case_ === "move_in";

/** The first half of a move that took a battery out and whose second half has not put it in anywhere. */
export type PendingMove = { serial: string; brand?: string; synthetic: boolean; fromNode?: string; fromDevice?: string; outSession: string };

const HEX16 = /^[0-9a-f]{16}$/;

/** The batteries "on the way" in the book: the ones a move took out of a group and nothing has taken in, with the session of the move out (the second half names it). An entry that does not say
 *  which session took it out is left out, because a move in cannot be tied to it. */
export function pendingMoves(book: ReadonlyArray<{ serial: string; brand?: string; status: string; synthetic?: boolean; events: ReadonlyArray<{ kind: string; reason?: string; session_id?: string; node?: string; device?: string }> }> | null | undefined): PendingMove[] {
  const found: PendingMove[] = [];
  for (const entry of book ?? []) {
    if (entry.status !== "in_transit") continue;
    const left = [...entry.events].reverse().find(event => event.kind === "service_end" && event.reason === "moved_out" && typeof event.session_id === "string" && HEX16.test(event.session_id));
    if (!left?.session_id) continue;
    found.push({ serial: entry.serial, brand: entry.brand, synthetic: entry.synthetic === true || entry.serial.startsWith(SYNTHETIC_PREFIX), fromNode: left.node, fromDevice: left.device, outSession: left.session_id });
  }
  return found;
}

/** The prefix no real serial may take: a key the owner made up for a battery with no readable serial starts with it. */
export const SYNTHETIC_PREFIX = "SYN-";
export const isSyntheticSerial = (serial: string | undefined): boolean => !!serial && serial.startsWith(SYNTHETIC_PREFIX);

/** The addresses of a group that are free, the one after the last first: where a module that comes in may go (the address is on the sticker of its slot). */
export function freeAddresses(group: Pick<ServiceGroup, "modules">): number[] {
  const used = new Set(group.modules.map(module => module.n));
  const last = group.modules[group.modules.length - 1]?.n ?? 0;
  const after: number[] = [], before: number[] = [];
  for (let n = last + 1; n <= 16; n += 1) if (!used.has(n)) after.push(n);
  for (let n = 1; n <= last; n += 1) if (!used.has(n)) before.push(n);
  return [...after, ...before];
}

/** Can this battery be put into the group: its sticker was read and says the serial that left. Never typed, as for a new battery. */
export function moveInReady(move: Pick<PendingMove, "serial">, scanned: Scanned | undefined): { ok: boolean; reason?: "no_scan" | "not_battery" | "other_battery" } {
  if (!scanned) return { ok: false, reason: "no_scan" };
  if (scanned.kind !== "battery") return { ok: false, reason: "not_battery" };
  if (scanned.serial.toLowerCase() !== move.serial.toLowerCase()) return { ok: false, reason: "other_battery" };
  return { ok: true };
}

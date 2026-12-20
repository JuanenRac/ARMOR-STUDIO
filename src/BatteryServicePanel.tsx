/**
 * Configuration > Battery maintenance > Service mode: a battery group is put in service while a module is taken away, replaced or added, so that the group that stops reporting is not taken
 * for broken. An administrator opens a session for a group (choosing the module from the list or by the sticker on it), follows the node's phases step by step (switch the group off, take
 * the module out, change the cables, switch it on, check), answers the questions of the node (a new serial, one missing, a different count, a different voltage, the cable, the time),
 * registers a new battery only by reading its sticker, and reads the book of batteries by serial number. Nothing is ever sent to a battery. See ARMOR-SERVER src/battery_service.ts.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, listSolar, readBatteryBook, readService, sendService, type BatteryBookEntry, type ServiceBoard, type ServiceRequest, type ServiceSessionLive } from "./api";
import { askConfirm } from "./askConfirm";
import { fill } from "./FirmwarePanel";
import { QrScanner } from "./QrScanner";
import {
  MAX_EXPECTED_MINUTES, SERVICE_CASES, answersFor, brandSendable, chainEffect, checkRemoval, classifyScan, durationText, expectedStep, groupsFrom, isOpen, isOverdue, masterOf, moduleBySerial,
  freeAddresses, moveInReady, newBatteryReady, nextSteps, pendingMoves, progressOf, searchBook, serialSendable, isSyntheticSerial, CASE_PATH,
  type PendingMove, type Scanned, type ServiceCase, type ServiceGroup, type SlotRef,
} from "./batteryServiceModel";

type Translate = (key: string) => string;
type Props = { t: Translate; origin: string; isAdmin: boolean; /** An operator may open and close the stops that bring the same battery back and the addition of one; only an administrator retires a battery. */ canOperate?: boolean };
type Note = { bad: boolean; text: string } | null;

const POLL_MS = 3000;
const BIND_WAIT_MS = 120_000;   // how long what was asked at the start is kept while the node has not yet said that the session is open

/** What was asked when a session was opened from here (the battery and its place), kept until the node's state carries it: the list of the server does not say them yet. */
type Remembered = { at: number; sessionId?: string; position?: number; battery?: { serial: string; brand?: string } };
const groupKey = (node: string, device: string) => `${node}/${device}`;

export function serviceError(t: Translate, error: unknown): string {
  const code = error instanceof ApiError ? error.code : "generic";
  if (code === "busy" && error instanceof ApiError && error.busyBy) return fill(t("bsv_err_busy_by"), error.busyBy);   // the group is busy: say who has it
  const words = t(`bsv_err_${code}`);
  return words === `bsv_err_${code}` ? `${t("bsv_err_generic")} (${code})` : words;
}

/** The phases of the path of a case, once each, in order. */
const pathOf = (case_: ServiceCase) => [...new Set(CASE_PATH[case_])];

function Progress({ t, session }: { t: Translate; session: ServiceSessionLive }) {
  const path = pathOf(session.case), here = progressOf(session).index;
  return <ol className="bsv-path" aria-label={t("bsv_path")}>{path.map((phase, index) => <li key={phase} className={index < here ? "done" : index === here ? "now" : ""} aria-current={index === here ? "step" : undefined}>{t(`bsv_phase_${phase}`)}</li>)}</ol>;
}

/** The two stickers of a removal: the slot of the group and the battery, each read once; what does not match is told. */
function RemovalCheck({ t, session, group, slot, battery, setSlot, setBattery }: { t: Translate; session: ServiceSessionLive; group?: ServiceGroup; slot?: SlotRef; battery?: Scanned; setSlot: (value: SlotRef | undefined) => void; setBattery: (value: Scanned | undefined) => void }) {
  const [reading, setReading] = useState<"" | "slot" | "battery">("");
  const chosen = { node: session.node, device: session.device, position: session.position ?? 0, serial: session.battery?.serial, brand: session.battery?.brand ?? group?.brand };
  const problems = session.position === undefined ? [] : checkRemoval(chosen, slot, battery?.kind === "battery" ? battery : undefined);
  const onText = (text: string) => {
    const scanned = classifyScan(text);
    if (reading === "slot" && scanned.kind === "slot") { setSlot({ node: scanned.node, device: scanned.device, position: scanned.position }); setReading(""); return true; }
    if (reading === "battery" && scanned.kind === "battery") { setBattery(scanned); setReading(""); return true; }
    return false;   // the other sticker (or something else) in front of the camera: keep looking
  };
  return <div className="bsv-removal" data-testid="service-removal">
    <p className="muted small">{t("bsv_removal_help")}</p>
    <div className="mt-buttons">
      <button type="button" onClick={() => setReading(reading === "slot" ? "" : "slot")}>{t("bsv_scan_slot")}</button>
      <button type="button" onClick={() => setReading(reading === "battery" ? "" : "battery")}>{t("bsv_scan_battery")}</button>
    </div>
    {reading && <QrScanner t={t} onText={onText} onClose={() => setReading("")} testId="service-scanner" />}
    {slot && <p className="muted small" data-testid="service-slot-read">{fill(t("bsv_slot_read"), slot.node, slot.device, slot.position)}</p>}
    {battery?.kind === "battery" && <p className="muted small" data-testid="service-battery-read">{fill(t("bsv_battery_read"), battery.brand, battery.serial)}</p>}
    {problems.map(problem => <p key={problem} className="notice bad" role="alert">{t(`bsv_problem_${problem}`)}</p>)}
    {(slot || battery) && problems.length === 0 && <p className="notice" role="status">{t("bsv_removal_ok")}</p>}
  </div>;
}

function SessionCard({ t, session, group, busy, isAdmin, send }: { t: Translate; session: ServiceSessionLive; group?: ServiceGroup; busy: boolean; isAdmin: boolean; send: (request: ServiceRequest, confirm?: string) => Promise<void> }) {
  const [slot, setSlot] = useState<SlotRef | undefined>();
  const [battery, setBattery] = useState<Scanned | undefined>();
  const [reading, setReading] = useState(false);
  const [newScan, setNewScan] = useState<Scanned | undefined>();
  const open = isOpen(session), base = { node: session.node, device: session.device, session_id: session.session_id };
  const overdue = isOverdue(session);
  const steps = open ? nextSteps(session.phase) : [], wanted = expectedStep(session), question = session.question, answers = answersFor(question).filter(value => isAdmin || value !== "leave_retired");
  const effect = group && session.position !== undefined ? chainEffect(group, session.position, session.case) : undefined;
  const warnings = session.warnings ?? effect?.warnings ?? [];
  const blindFrom = session.blind_from ?? effect?.blindFrom;
  const current = (group?.modules ?? []).flatMap(module => (module.serial ? [module.serial] : []));
  const ready = newBatteryReady(newScan, current);
  const sendable = ready.ok && ready.serial !== undefined && serialSendable(ready.serial) && (newScan?.kind !== "battery" || brandSendable(newScan.brand) || newScan.brand === "unknown");

  const answer = (value: ServiceRequest["answer"]) => send({ ...base, op: "answer", answer: value, ...(value === "new_battery" ? { serial: ready.serial, serial_source: "qr" } : {}) } as ServiceRequest);
  const onNewText = (text: string) => { const scanned = classifyScan(text); if (scanned.kind !== "battery") return false; setNewScan(scanned); setReading(false); return true; };

  return <article className="stack-card bsv-session" data-testid={`service-session-${session.node}-${session.device}`}>
    <h4>{session.node} / {session.device} <span className="chip">{t(`bsv_case_${session.case}`)}</span></h4>
    <p className="muted small">{t(`bsv_phase_${session.phase}`)}{session.by ? ` · ${fill(t("bsv_by"), session.by)}` : ""}{open ? ` · ${durationText(session.elapsed_s)}${session.expected_s ? ` / ${durationText(session.expected_s)}` : ""}` : session.outcome ? ` · ${t(`bsv_outcome_${session.outcome}`)}` : ""}</p>
    {session.battery && <p className="muted small" data-testid="service-battery">{session.battery.serial}{session.synthetic || isSyntheticSerial(session.battery.serial) ? <> <span className="chip" data-testid="service-synthetic">{t("bsv_synthetic")}</span></> : null}</p>}
    {session.link_warning && <p className={session.link_warning === "partner_open" ? "muted small" : "notice bad"} role={session.link_warning === "partner_open" ? "status" : "alert"} data-testid="service-link-warning">{t(`bsv_link_${session.link_warning}`)}</p>}
    {open && <Progress t={t} session={session} />}
    {open && session.group_data !== "reading" && <p className="notice" role="status" data-testid="service-nodata">{session.group_data === "none" ? t("bsv_data_none") : fill(t("bsv_data_partial"), session.blind_from ?? blindFrom ?? "?")}</p>}
    {open && overdue && <p className="notice bad" role="alert" data-testid="service-overdue">{t("bsv_overdue")}{session.overdue_s !== undefined ? ` ${fill(t("bsv_overdue_by"), durationText(session.overdue_s))}` : ""}</p>}
    {session.reconciled && <p className="muted small" data-testid="service-reconciled">{t("bsv_reconciled")}</p>}
    {open && session.phase === "preparing" && warnings.length > 0 && <div data-testid="service-warnings"><p><strong>{t("bsv_before")}</strong></p><ul>{warnings.map(code => <li key={code}>{t(`bsv_warn_${code}`)}</li>)}
      {effect && effect.blindFrom !== undefined && <li>{fill(t("bsv_blind"), effect.blindFrom, effect.blindTo ?? effect.blindFrom, effect.blindCount)}</li>}</ul></div>}
    {open && <p data-testid="service-instruction">{t(`bsv_do_${session.phase}`)}</p>}
    {open && effect && session.master_involved !== false && (session.phase === "removed" || session.phase === "rewired") && masterOf(group!) === session.position && <ol className="bsv-master" data-testid="service-master-guide">
      {[1, 2, 3, 4].map(step => <li key={step}>{t(`bsv_master_${step}`)}</li>)}</ol>}
    {open && (session.phase === "group_off" || session.phase === "removed") && <RemovalCheck t={t} session={session} group={group} slot={slot} battery={battery} setSlot={setSlot} setBattery={setBattery} />}
    {open && session.voltage_delta_mv !== undefined && <p className={session.voltage_over || session.question === "voltage_mismatch" ? "notice bad" : "muted small"}>{fill(t("bsv_voltage_delta"), session.voltage_delta_mv)}</p>}
    {open && (session.modules_expected || session.modules_seen) && <table className="mt-table" data-testid="service-serials">
      <thead><tr><th>#</th><th>{t("bsv_expected")}</th><th>{t("bsv_seen")}</th></tr></thead>
      <tbody>{Array.from({ length: Math.max(session.modules_expected?.length ?? 0, session.modules_seen?.length ?? 0) }, (_, index) => {
        const want = session.modules_expected?.[index], saw = session.modules_seen?.find(item => item.n === index + 1)?.serial ?? session.modules_seen?.[index]?.serial;
        return <tr key={index} className={want !== undefined && saw !== undefined && want !== saw ? "bad" : ""}><td>{index + 1}</td><td>{want ?? "–"}</td><td>{saw ?? "–"}</td></tr>;
      })}</tbody></table>}

    {open && question !== "none" && <div className="bsv-question" role="group" aria-label={t("bsv_question")} data-testid="service-question">
      <p><strong>{t(`bsv_q_${question}`)}</strong></p>
      {question === "serial_conflict" && session.serial_conflict && session.serial_conflict.length > 0 && <p className="notice bad" role="alert" data-testid="service-conflict">{fill(t("bsv_conflict_serials"), session.serial_conflict.join(", "))}</p>}
      {question === "serial_new" && <div>
        <p className="muted small">{t("bsv_new_help")}</p>
        <button type="button" onClick={() => setReading(!reading)}>{t("bsv_scan_new")}</button>
        {reading && <QrScanner t={t} onText={onNewText} onClose={() => setReading(false)} testId="service-new-scanner" />}
        {newScan?.kind === "battery" && <p className="muted small" data-testid="service-new-read">{fill(t("bsv_battery_read"), newScan.brand, newScan.serial)}</p>}
        {newScan && !ready.ok && <p className="notice bad" role="alert">{t(`bsv_new_${ready.reason}`)}</p>}
        {ready.ok && !sendable && <p className="notice bad" role="alert">{t("bsv_new_unsendable")}</p>}
      </div>}
      <div className="mt-buttons">{answers.map(value => <button key={value} type="button" disabled={busy || (value === "new_battery" && !sendable)} data-testid={`service-answer-${value}`} onClick={() => void answer(value)}>{t(`bsv_a_${value}`)}</button>)}</div>
    </div>}

    {open && <div className="mt-buttons" data-testid="service-steps">
      {steps.map(target => <button key={target} type="button" disabled={busy} className={target === wanted ? "primary" : ""} data-testid={`service-step-${target}`} onClick={() => void send({ ...base, op: "step", to: target })}>{t(`bsv_step_${target}`)}</button>)}
      {(session.phase === "verifying" || session.phase === "awaiting_answer") && <button type="button" disabled={busy} data-testid="service-close" onClick={() => void send({ ...base, op: "close" })}>{t("bsv_close")}</button>}
      {session.expected_s !== undefined && [30, 60].map(minutes => <button key={minutes} type="button" disabled={busy} onClick={() => void send({ ...base, op: "extend", add_minutes: minutes })}>{fill(t("bsv_extend"), minutes)}</button>)}
      <button type="button" disabled={busy} data-testid="service-cancel" onClick={() => void send({ ...base, op: "cancel", reason: "cancelled from Studio" }, t("bsv_confirm_cancel"))}>{t("bsv_cancel")}</button>
    </div>}
  </article>;
}

function StartForm({ t, groups, busy, isAdmin, start }: { t: Translate; groups: ServiceGroup[]; busy: boolean; isAdmin: boolean; start: (request: ServiceRequest) => Promise<void> }) {
  const [key, setKey] = useState("");
  const [case_, setCase] = useState<ServiceCase>("short");
  const [minutes, setMinutes] = useState(60);
  const [position, setPosition] = useState<number | "">("");
  const [scanned, setScanned] = useState<Scanned | undefined>();
  const [reading, setReading] = useState(false);
  const [bridge, setBridge] = useState(false);
  const [note, setNote] = useState("");
  const group = groups.find(item => `${item.node}/${item.device}` === key) ?? groups[0];
  const adding = case_ === "add";
  const module = !adding && group && position !== "" ? group.modules.find(item => item.n === position) : undefined;
  const effect = group && !adding && position !== "" ? chainEffect(group, position, case_) : undefined;
  const serial = module?.serial;
  const valid = !!group && Number.isInteger(minutes) && minutes >= 1 && minutes <= MAX_EXPECTED_MINUTES
    && (adding || (position !== "" && !!serial && serialSendable(serial) && (group.brand === "unknown" || brandSendable(group.brand))));

  const onText = (text: string) => {
    const code = classifyScan(text);
    if (code.kind === "battery" && group) {
      const found = moduleBySerial(group, code.serial);
      if (!found) { setNote(t("bsv_scan_not_in_group")); return false; }
      setNote(""); setScanned(code); setPosition(found.n); setReading(false); return true;
    }
    if (code.kind === "slot") {
      const target = groups.find(item => item.node === code.node && item.device === code.device);
      if (!target) { setNote(t("bsv_scan_slot_unknown")); return false; }
      setNote(""); setKey(`${target.node}/${target.device}`); setPosition(code.position); setReading(false); return true;
    }
    setNote(t("bsv_scan_other"));
    return false;
  };

  const submit = () => {
    if (!valid || !group) return;
    const brand = module ? group.brand : undefined;
    void start({
      node: group.node, device: group.device, op: "start", case: case_, expected_minutes: minutes, origin: "studio",
      ...(adding || !module || !serial ? {} : { battery: { serial, ...(brand && brand !== "unknown" ? { brand } : {}) }, position: module.n }),
      ...(case_ === "long" && bridge ? { bridge: true } : {}),
    });
  };

  if (groups.length === 0) return <p className="muted" data-testid="service-no-groups">{t("bsv_no_groups")}</p>;
  return <article className="stack-card" data-testid="service-start">
    <h4>{t("bsv_start_title")}</h4>
    <p className="muted small">{t("bsv_start_help")}</p>
    <label className="pin-field">{t("bsv_group")}<select value={`${group?.node}/${group?.device}`} onChange={event => { setKey(event.target.value); setPosition(""); setScanned(undefined); }} data-testid="service-group">
      {groups.map(item => <option key={`${item.node}/${item.device}`} value={`${item.node}/${item.device}`}>{item.node} / {item.name}{item.example ? ` (${t("bsv_example")})` : ""}</option>)}</select></label>
    <label className="pin-field">{t("bsv_case")}<select value={case_} onChange={event => { setCase(event.target.value as ServiceCase); setNote(""); }} data-testid="service-case">
      {SERVICE_CASES.filter(value => value !== "move_in" && (isAdmin || value === "short" || value === "add")).map(value => <option key={value} value={value}>{t(`bsv_case_${value}`)}</option>)}</select></label>
    <p className="muted small">{t(`bsv_case_help_${case_}`)}</p>
    <label className="pin-field">{t("bsv_minutes")}<input type="number" min={1} max={MAX_EXPECTED_MINUTES} value={minutes} onChange={event => setMinutes(Number(event.target.value))} data-testid="service-minutes" /></label>
    {!adding && <>
      <label className="pin-field">{t("bsv_module")}<select value={position} onChange={event => { setPosition(event.target.value === "" ? "" : Number(event.target.value)); setScanned(undefined); }} data-testid="service-module">
        <option value="">–</option>
        {group?.modules.map(item => <option key={item.n} value={item.n} disabled={!item.serial}>{`#${item.n}${item.n === masterOf(group) ? ` (${t("bsv_master")})` : ""} · ${item.serial ?? t("bsv_no_serial")}`}</option>)}</select></label>
      <div className="mt-buttons"><button type="button" onClick={() => setReading(!reading)} data-testid="service-scan-start">{t("bsv_scan_pick")}</button></div>
      {reading && <QrScanner t={t} onText={onText} onClose={() => setReading(false)} testId="service-start-scanner" />}
      {scanned?.kind === "battery" && <p className="muted small">{fill(t("bsv_battery_read"), scanned.brand, scanned.serial)}</p>}
      {position !== "" && module && !module.serial && <p className="notice bad" role="alert">{t("bsv_no_serial_help")}</p>}
      {serial && !serialSendable(serial) && <p className="notice bad" role="alert">{t("bsv_serial_unsendable")}</p>}
    </>}
    {case_ === "long" && effect?.blindFrom !== undefined && group && position !== "" && masterOf(group) !== position && <label><input type="checkbox" checked={bridge} onChange={event => setBridge(event.target.checked)} /> {t("bsv_bridge")}</label>}
    {note && <p className="notice bad" role="alert">{note}</p>}
    {effect && <ul data-testid="service-preview">{effect.warnings.map(code => <li key={code}>{t(`bsv_warn_${code}`)}</li>)}
      {effect.blindFrom !== undefined && <li>{fill(t("bsv_blind"), effect.blindFrom, effect.blindTo ?? effect.blindFrom, effect.blindCount)}</li>}</ul>}
    <div className="mt-buttons"><button type="button" disabled={!valid || busy} onClick={submit} data-testid="service-open">{t("bsv_open")}</button></div>
  </article>;
}

/** One battery on the way: the group and the address that take it in and its sticker, which has to be read and say the serial that left (it is never typed). */
function MoveRow({ t, move, groups, busy, start }: { t: Translate; move: PendingMove; groups: ServiceGroup[]; busy: boolean; start: (request: ServiceRequest) => Promise<void> }) {
  const [key, setKey] = useState("");
  const [address, setAddress] = useState<number | "">("");
  const [reading, setReading] = useState(false);
  const [scanned, setScanned] = useState<Scanned | undefined>();
  const group = groups.find(item => groupKey(item.node, item.device) === key) ?? groups[0];
  const free = group ? freeAddresses(group) : [];
  const place = address !== "" && free.includes(address) ? address : free[0];
  const ready = moveInReady(move, scanned);
  const sendable = serialSendable(move.serial) && (!move.brand || move.brand === "unknown" || brandSendable(move.brand));
  const onText = (text: string) => { const code = classifyScan(text); if (code.kind !== "battery") return false; setScanned(code); setReading(false); return true; };
  return <li data-testid={`service-move-${move.serial}`}>
    <strong>{move.serial}</strong>{move.synthetic && <> <span className="chip">{t("bsv_synthetic")}</span></>}{move.fromNode ? ` · ${fill(t("bsv_move_from"), move.fromNode, move.fromDevice ?? "?")}` : ""}
    <label className="pin-field">{t("bsv_move_to")}<select value={group ? groupKey(group.node, group.device) : ""} onChange={event => { setKey(event.target.value); setAddress(""); }} data-testid="service-move-group">
      {groups.map(item => <option key={groupKey(item.node, item.device)} value={groupKey(item.node, item.device)}>{item.node} / {item.name}</option>)}</select></label>
    <label className="pin-field">{t("bsv_move_address")}<select value={place ?? ""} onChange={event => setAddress(Number(event.target.value))} data-testid="service-move-address">
      {free.map(n => <option key={n} value={n}>{n}</option>)}</select></label>
    <div className="mt-buttons">
      <button type="button" onClick={() => setReading(!reading)} data-testid="service-move-scan">{t("bsv_scan_new")}</button>
      <button type="button" disabled={busy || !group || place === undefined || !ready.ok || !sendable} data-testid="service-move-in" onClick={() => group && place !== undefined && void start({
        node: group.node, device: group.device, op: "start", case: "move_in", link_session_id: move.outSession, expected_minutes: 60, origin: "studio", position: place,
        battery: { serial: move.serial, ...(move.brand && move.brand !== "unknown" ? { brand: move.brand } : {}) },
      })}>{t("bsv_move_put_in")}</button>
    </div>
    {reading && <QrScanner t={t} onText={onText} onClose={() => setReading(false)} testId="service-move-scanner" />}
    {scanned?.kind === "battery" && <p className="muted small" data-testid="service-move-read">{fill(t("bsv_battery_read"), scanned.brand, scanned.serial)}</p>}
    {scanned && !ready.ok && <p className="notice bad" role="alert">{t(`bsv_move_${ready.reason}`)}</p>}
  </li>;
}

/** The batteries a move took out of a group and nothing has put in yet, with the group and the address to put each one into. Only an administrator moves a battery. */
function MovesCard({ t, book, groups, busy, isAdmin, start }: { t: Translate; book: BatteryBookEntry[] | null | undefined; groups: ServiceGroup[]; busy: boolean; isAdmin: boolean; start: (request: ServiceRequest) => Promise<void> }) {
  const moves = pendingMoves(book);
  if (moves.length === 0) return null;
  return <article className="stack-card" data-testid="service-moves">
    <h4>{t("bsv_moves_title")}</h4>
    <p className="muted small">{t("bsv_moves_help")}</p>
    {!isAdmin ? <p className="notice" role="status">{t("bsv_move_admin_only")}</p> : <ul>{moves.map(move => <MoveRow key={move.outSession} t={t} move={move} groups={groups} busy={busy} start={start} />)}</ul>}
  </article>;
}

const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");

function BookView({ t, book }: { t: Translate; book: BatteryBookEntry[] | null | undefined }) {
  const [query, setQuery] = useState("");
  if (book === undefined) return null;
  if (book === null) return <p className="notice" role="alert">{t("bsv_book_unreadable")}</p>;
  const shown = searchBook(book, query);
  return <article className="stack-card" data-testid="service-book">
    <h4>{t("bsv_book_title")}</h4>
    <p className="muted small">{t("bsv_book_help")}</p>
    <label className="pin-field">{t("bsv_book_search")}<input value={query} onChange={event => setQuery(event.target.value)} data-testid="service-book-search" /></label>
    {shown.length === 0 ? <p className="muted">{t("bsv_book_none")}</p> : <ul className="bsv-book">{shown.map(entry => <li key={entry.serial} data-testid={`service-book-${entry.serial}`}>
      <details><summary><strong>{entry.serial}</strong>{entry.synthetic || isSyntheticSerial(entry.serial) ? <> <span className="chip">{t("bsv_synthetic")}</span></> : null} · {[entry.brand, entry.model].filter(Boolean).join(" ")} · <span className={`chip ${entry.status === "retired" ? "bad" : ""}`}>{t(`bsv_status_${entry.status}`)}</span>
        {entry.node ? ` · ${entry.node}/${entry.device ?? "?"}${entry.position ? ` #${entry.position}` : ""}` : ""}</summary>
        {(entry.cycles !== undefined || entry.health_percent !== undefined) && <p className="muted small">{[entry.cycles !== undefined ? fill(t("bsv_cycles"), entry.cycles) : "", entry.health_percent !== undefined ? fill(t("bsv_health"), entry.health_percent) : ""].filter(Boolean).join(" · ")}</p>}
        <ol>{[...entry.events].reverse().map((event, index) => <li key={index}>{dateOf(event.at_ms)} · {t(`bsv_event_${event.kind}`)}{event.by ? ` · ${event.by}` : ""}{event.from_node ? ` · ${fill(t("bsv_event_from"), event.from_node, event.from_device ?? "?")}` : ""}{event.other_serial ? ` · ${event.other_serial}` : ""}{event.reason ? ` · ${event.reason}` : ""}</li>)}</ol>
      </details></li>)}</ul>}
  </article>;
}

export function BatteryServicePanel({ t, origin, isAdmin, canOperate = false }: Props) {
  const allowed = isAdmin || canOperate;
  const [board, setBoard] = useState<ServiceBoard | null | undefined>(undefined);   // undefined: reading; null: could not be read
  const [book, setBook] = useState<BatteryBookEntry[] | null | undefined>(undefined);
  const [groups, setGroups] = useState<ServiceGroup[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const started = useRef(new Map<string, Remembered>());

  /** Takes a board from the server: binds what was remembered to the session that opened, and forgets what belongs to a session that is over. */
  const take = useCallback((answer: ServiceBoard) => {
    const open = answer.sessions.filter(isOpen);
    for (const [key, entry] of started.current) {
      const mine = open.find(item => groupKey(item.node, item.device) === key);
      if (!entry.sessionId && mine) entry.sessionId = mine.session_id;
      if (entry.sessionId ? !open.some(item => item.session_id === entry.sessionId) : Date.now() - entry.at > BIND_WAIT_MS) started.current.delete(key);
    }
    setBoard(answer);
  }, []);

  const load = useCallback(async () => {
    try { const answer = await readService(origin); if (typeof answer?.enabled === "boolean") take(answer); else setBoard(null); } catch { setBoard(null); }
    try { setBook((await readBatteryBook(origin)).batteries); } catch { setBook(null); }
  }, [origin, take]);
  useEffect(() => { if (allowed) void load(); }, [load, allowed]);
  useEffect(() => { if (allowed) void listSolar(origin).then(all => setGroups(groupsFrom(all.devices))).catch(() => setGroups([])); }, [origin, allowed]);

  const live = !!board && board.enabled && (board.sessions.some(isOpen) || board.orders.some(order => order.state === "waiting"));
  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => { void readService(origin).then(take).catch(() => undefined); }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [live, origin, take]);

  const send = useCallback(async (request: ServiceRequest, confirm?: string) => {
    if (confirm && !(await askConfirm(confirm, t))) return;
    setBusy(true); setNote(null);
    try {
      await sendService(origin, request);
      if (request.op === "start") started.current.set(groupKey(request.node, request.device), { at: Date.now(), position: request.position, battery: request.battery });
      setNote({ bad: false, text: t("bsv_sent") });
    }
    catch (error) { setNote({ bad: true, text: serviceError(t, error) }); }   // a group that is busy is told by the session that is open, which is listed with who opened it
    setBusy(false);
    await load();
  }, [origin, t, load]);

  const byKey = useMemo(() => new Map(groups.map(group => [groupKey(group.node, group.device), group])), [groups]);
  /** The session as the server lists it, with the battery and the place that were asked for when it was opened from here when the list does not carry them. */
  const withKnown = (session: ServiceSessionLive): ServiceSessionLive => {
    const entry = started.current.get(groupKey(session.node, session.device));
    return entry && entry.sessionId === session.session_id ? { position: entry.position, battery: entry.battery, ...session } : session;
  };
  if (!allowed || board === undefined) return null;

  const open = board?.sessions.filter(isOpen) ?? [], ended = board?.sessions.filter(item => !isOpen(item)) ?? [];
  const lastOrder = board?.orders.at(-1);
  // A move that stopped half way: batteries the book keeps "on the way", plus the sessions whose other half is gone; told at the top, not only in the card of the move.
  const transit = Math.max((book ?? []).filter(entry => entry.status === "in_transit").length, (board?.sessions ?? []).filter(item => item.link_warning === "no_partner" || item.link_warning === "partner_cancelled").length);
  return <section className="bsv" data-testid="battery-service">
    <article className="stack-card">
      <p className="eyebrow">{t("bsv_kicker")}</p>
      <h3>{t("bsv_title")}</h3>
      <p className="muted">{t("bsv_help")}</p>
      {board === null ? <p className="notice" role="alert">{t("bsv_unreadable")}</p> : !board.enabled ? <p className="notice bad" role="status" data-testid="service-off">{t("bsv_off")}</p> : <>
        {note && <p className={note.bad ? "notice bad" : "notice"} role={note.bad ? "alert" : "status"} data-testid="service-note">{note.text}</p>}
        {transit > 0 && <p className="notice bad" role="alert" data-testid="service-transit-alert">{fill(t("bsv_transit_alert"), transit)}</p>}
        {lastOrder?.state === "waiting" && <p className="muted small" role="status">{t("bsv_waiting")}</p>}
        {lastOrder && (lastOrder.state === "refused" || lastOrder.state === "no_answer") && <p className="notice bad" role="alert" data-testid="service-order-result">{t(`bsv_order_${lastOrder.state}`)}{lastOrder.refusal ? ` (${lastOrder.refusal})` : ""}</p>}
      </>}
    </article>
    {board?.enabled && <>
      {open.length === 0 ? <p className="muted" data-testid="service-none-open">{t("bsv_none_open")}</p> : open.map(item => withKnown(item)).map(session => <SessionCard key={session.session_id} t={t} session={session} group={byKey.get(`${session.node}/${session.device}`)} busy={busy} isAdmin={isAdmin} send={send} />)}
      <StartForm t={t} groups={groups.filter(group => !open.some(item => item.node === group.node && item.device === group.device))} busy={busy} isAdmin={isAdmin} start={send} />
      {ended.length > 0 && <article className="stack-card" data-testid="service-ended"><h4>{t("bsv_ended")}</h4><ul>{ended.map(item => <li key={item.session_id}>{item.node}/{item.device} · {t(`bsv_case_${item.case}`)} · {item.phase === "cancelled" ? t("bsv_phase_cancelled") : t(`bsv_outcome_${item.outcome ?? "reinstated"}`)} · {dateOf(item.at_ms)}</li>)}</ul></article>}
    </>}
    <MovesCard t={t} book={book} groups={groups.filter(group => !open.some(item => item.node === group.node && item.device === group.device))} busy={busy} isAdmin={isAdmin} start={send} />
    <BookView t={t} book={book} />
    <div className="mt-buttons"><button type="button" onClick={() => void load()}>{t("bsv_refresh")}</button></div>
  </section>;
}

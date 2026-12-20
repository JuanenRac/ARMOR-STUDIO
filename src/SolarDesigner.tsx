/**
 * The Solar Designer: draw the solar installation (panels, inverters and charge controllers, batteries, solar nodes, the wall screen, protections and loads), join ports with cables that
 * can be routed as one likes, tie the equipment to what the server reads to see it live, and jump to the menus and the other designers it belongs with. This component owns the editing
 * session (tools, selection, undo and redo, zoom and pan, the keyboard); the model, the operations, the checks, the ties and the storage are in ./solarDesign.
 * It only reads: nothing here writes to or switches any equipment.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { askConfirm } from "./askConfirm";
import { CableHandles, CableLine } from "./cable/Cable";
import { cableHandles, dragCable, removeCablePoint, type CableHandle, type CableEnd } from "./cable/geometry";
import { isTypingTarget, viewKey, zoomView } from "./designerKeys";
import type { RoofItem, View as MenuView } from "./domain";
import { MenuTitle } from "./menuLogos";
import { analyse, type Issue } from "./solarDesign/analysis";
import { addEquipment, addRoofArray, crossReferences, knownEquipment, liveOf, missingEquipment, roofPanels, type AlarmLike, type Live, type NodeHealthLike, type OtherDesigns } from "./solarDesign/links";
import {
  CATEGORY_COLOUR, CATEGORY_ORDER, DOMAIN_COLOUR, GRID, designBounds, kindDef, kindsIn, linksOf, portEnd, portOf, snap, summaryOf, wireDomain, wireEnds, wireRoute,
  type Design, type Element, type Frame, type FrameColour, type Link, type PortRef, type PropDef, type Wire,
} from "./solarDesign/model";
import {
  addElement, addFrame, canConnect, connect, duplicateElement, elementsInFrame, moveElement, nudgeElements, removeElement, removeFrame, removeWire, renameElement, setBinding, setProp,
  setWirePoints, updateFrame, updateWire,
} from "./solarDesign/ops";
import { EstimatePanel } from "./solarDesign/EstimatePanel";
import { emptyDesign, examplePreset } from "./solarDesign/presets";
import { SolarBody, SolarSwatch } from "./solarDesign/symbols";
import { buildSolarDoc, parseSolarDoc } from "./solarDesign/sync";
import type { SyncStatus } from "./solarDesign/useSolarSync";
import { CONNECTION_LABEL, formatPower, type SolarDeviceView, type SolarRegistration } from "./solarModel";
import { useViewActive } from "./viewSlots";
import "./electrical/electrical.css";
import "./electrical/group.css";
import "./solarDesign/solar-designer.css";

type Props = {
  t: (key: string) => string;
  /** The server, asked for the place of the weather and for the recorded energy (without it the estimate uses the shipped sun hours). */
  origin?: string;
  design: Design; setDesign: (next: Design) => void; status: SyncStatus;
  solarDevices: SolarDeviceView[]; solarWaiting: SolarRegistration[];
  /** The health the nodes report (the solar nodes and the wall screens among them). */
  health?: NodeHealthLike[];
  alarms?: AlarmLike[];
  /** The panels drawn on the roofs of the site design. */
  roofItems?: readonly RoofItem[];
  /** The other drawings, to say where else the same node or equipment is drawn. */
  others?: OtherDesigns;
  /** Go to another menu; `focus` is the equipment (`node/device`) to show there. */
  open?: (view: MenuView, focus?: string) => void;
  openVersions?: () => void;
};
type Selection = { kind: "element" | "wire" | "frame"; id: string } | null;
type Tool = "select" | "wire";
type View = { x: number; y: number; k: number };
type Point = { x: number; y: number };
type Gesture = {
  type: "element" | "frame" | "resize" | "pan" | "cable"; id: string; start: Point; origin: Point; before: Design; moved: boolean; carried?: string[];
  handle?: CableHandle; ends?: { from: CableEnd; to: CableEnd };
};

const HISTORY_LIMIT = 100, COALESCE_MS = 800, MIN_ZOOM = 0.15, MAX_ZOOM = 3;
const FRAME_COLOURS: Record<FrameColour, string> = { cyan: "#22d3ee", amber: "#fbbf24", green: "#34d399", violet: "#a78bfa", rose: "#fb7185", slate: "#94a3b8" };
const BRANDS: Record<string, string> = { ant: "ANT", jk: "JK", daly: "Daly", jbd: "JBD", lifepo4: "LiFePO4", nmc: "NMC", agm: "AGM", gel: "GEL", l1: "L1", l2: "L2", l3: "L3", "s3-wifi": "ESP32-S3 Wi-Fi", "s3-eth": "ESP32-S3 Ethernet" };
const LINK_NAMES: Record<string, string> = { ...CONNECTION_LABEL, ethernet: "Ethernet" };
const TONE_COLOUR = { on: "#34d399", stale: "#fbbf24", off: "#94a3b8", alarm: "#f87171" } as const;
const format = (template: string, args: ReadonlyArray<string | number>): string => template.replace(/\{(\d+)\}/g, (_match, index: string) => String(args[Number(index)] ?? ""));

export function SolarDesigner({ t, origin, design, setDesign, status, solarDevices, solarWaiting, health = [], alarms = [], roofItems = [], others = {}, open, openVersions }: Props) {
  const [tool, setTool] = useState<Tool>("select");
  const [place, setPlace] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [activePoint, setActivePoint] = useState<number | null>(null);
  const [wireFrom, setWireFrom] = useState<PortRef | null>(null);
  const [hoverPort, setHoverPort] = useState<PortRef | null>(null);
  const [pointer, setPointer] = useState<Point | null>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, k: 1 });
  const [panel, setPanel] = useState<"properties" | "checks" | "estimate">("properties");
  const [notice, setNotice] = useState("");
  const [, setVersion] = useState(0);
  const canvas = useRef<HTMLDivElement>(null), svgRef = useRef<SVGSVGElement>(null), fileInput = useRef<HTMLInputElement>(null);
  const designRef = useRef(design), viewRef = useRef(view);
  designRef.current = design; viewRef.current = view;
  const past = useRef<Design[]>([]), future = useRef<Design[]>([]), lastKey = useRef<{ key: string; at: number } | null>(null);
  const drag = useRef<Gesture | null>(null);
  const fitted = useRef(false);
  const label = (kind: string) => t(`sold_el_${kind}`);
  const nameOf = (element: Element) => element.name || label(element.kind);

  // ---- the design, with history ----
  const touch = () => setVersion(value => value + 1);
  const commit = (next: Design, key?: string) => {
    if (next === designRef.current) return;
    const now = Date.now();
    if (!(key && lastKey.current?.key === key && now - lastKey.current.at < COALESCE_MS)) {
      past.current.push(designRef.current);
      if (past.current.length > HISTORY_LIMIT) past.current.shift();
    }
    lastKey.current = key ? { key, at: now } : null;
    future.current = [];
    designRef.current = next;
    setDesign(next);
    touch();
  };
  const select = (next: Selection) => { setSelection(next); setActivePoint(null); };
  const keepSelection = (current: Design) => {
    setSelection(item => !item ? item : (item.kind === "element" ? current.elements : item.kind === "wire" ? current.wires : current.frames).some(found => found.id === item.id) ? item : null);
    setActivePoint(null);
  };
  const step = (from: typeof past, to: typeof future) => {
    const next = from.current.pop();
    if (!next) return;
    to.current.push(designRef.current);
    designRef.current = next; lastKey.current = null; setDesign(next); keepSelection(next); touch();
  };
  const undo = () => step(past, future);
  const redo = () => step(future, past);

  // ---- what the checks and the server say ----
  const analysis = useMemo(() => analyse(design), [design]);
  const toneOf = useMemo(() => {
    const tones = new Map<string, "warn" | "bad">();
    for (const issue of analysis.issues) if (issue.element && issue.level !== "info") { if (issue.level === "error") tones.set(issue.element, "bad"); else if (!tones.has(issue.element)) tones.set(issue.element, "warn"); }
    return tones;
  }, [analysis]);
  const errors = analysis.issues.filter(issue => issue.level === "error").length, warnings = analysis.issues.filter(issue => issue.level === "warn").length;
  const known = useMemo(() => knownEquipment(solarDevices, solarWaiting), [solarDevices, solarWaiting]);
  const missing = useMemo(() => missingEquipment(design, known), [design, known]);
  const roof = useMemo(() => roofPanels(roofItems), [roofItems]);
  const liveData = { devices: solarDevices, waiting: solarWaiting, health, alarms };

  // ---- the view ----
  const size = useRef({ width: 900, height: 600 });
  const fit = useCallback(() => {
    const box = designBounds(designRef.current), { width, height } = size.current;
    if (!box) { setView({ x: 60, y: 60, k: 1 }); return; }
    const margin = 60, k = Math.min(1.4, Math.max(MIN_ZOOM, Math.min((width - margin * 2) / Math.max(1, box.maxX - box.minX), (height - margin * 2) / Math.max(1, box.maxY - box.minY))));
    setView({ k, x: (width - (box.maxX - box.minX) * k) / 2 - box.minX * k, y: (height - (box.maxY - box.minY) * k) / 2 - box.minY * k });
  }, []);
  useLayoutEffect(() => {
    const host = canvas.current;
    if (!host) return;
    const measure = () => { const box = host.getBoundingClientRect(); size.current = { width: box.width, height: box.height }; if (!fitted.current && box.width > 0) { fitted.current = true; fit(); } };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [fit]);
  const toWorld = (event: { clientX: number; clientY: number }): Point => {
    const box = svgRef.current?.getBoundingClientRect(), current = viewRef.current;
    return { x: (event.clientX - (box?.left ?? 0) - current.x) / current.k, y: (event.clientY - (box?.top ?? 0) - current.y) / current.k };
  };
  useEffect(() => {
    const host = canvas.current;
    if (!host) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = svgRef.current?.getBoundingClientRect(), current = viewRef.current;
      if (!box) return;
      const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.k * Math.exp(-event.deltaY * 0.0015)));
      const px = event.clientX - box.left, py = event.clientY - box.top;
      setView({ k, x: px - (px - current.x) * (k / current.k), y: py - (py - current.y) * (k / current.k) });
    };
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, []);

  // ---- placing and joining ----
  const say = (text: string) => setNotice(text);
  const placeAt = (kind: string, point: Point, keep: boolean) => {
    const def = kindDef(kind);
    if (!def) return;
    const added = addElement(designRef.current, kind, point.x - def.w / 2, point.y - def.h / 2);
    if (!added) { say(t("sold_err_too_many")); return; }
    commit(added.design);
    select({ kind: "element", id: added.id });
    if (!keep) setPlace(null);
  };
  const finishWire = (target: PortRef) => {
    if (!wireFrom || (wireFrom.element === target.element && wireFrom.port === target.port)) return;
    const result = connect(designRef.current, wireFrom, target);
    if (!result.ok) { say(t(`sold_err_${result.error}`)); return; }
    commit(result.design);
    select({ kind: "wire", id: result.id });
    setWireFrom(null); setNotice("");
  };
  const onPortDown = (event: ReactPointerEvent, ref: PortRef) => {
    event.stopPropagation();
    if (event.button !== 0) return;
    if (wireFrom) { finishWire(ref); return; }
    setWireFrom(ref); setPlace(null);
    say(t("elWiringHint"));
  };
  const onPortUp = (event: ReactPointerEvent, ref: PortRef) => {
    if (!wireFrom || (wireFrom.element === ref.element && wireFrom.port === ref.port)) return;
    event.stopPropagation();
    finishWire(ref);
  };
  const cancel = () => { setWireFrom(null); setPlace(null); setNotice(""); if (tool === "wire") setTool("select"); };

  // ---- the pointer ----
  const begin = (gesture: Omit<Gesture, "before" | "moved">) => { drag.current = { ...gesture, before: designRef.current, moved: false }; };
  const onBackgroundDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    const point = toWorld(event);
    if (event.button === 0 && place) { placeAt(place, point, event.shiftKey); return; }
    if (event.button === 0 && wireFrom) { setWireFrom(null); setNotice(""); return; }
    if (event.button === 0 && tool === "select") select(null);
    begin({ type: "pan", id: "", start: { x: event.clientX, y: event.clientY }, origin: { x: viewRef.current.x, y: viewRef.current.y } });
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onElementDown = (event: ReactPointerEvent, element: Element) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (place) return;
    select({ kind: "element", id: element.id });
    if (wireFrom) return;
    begin({ type: "element", id: element.id, start: toWorld(event), origin: { x: element.x, y: element.y } });
  };
  const onFrameDown = (event: ReactPointerEvent, frame: Frame, resize: boolean) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    select({ kind: "frame", id: frame.id });
    begin({ type: resize ? "resize" : "frame", id: frame.id, start: toWorld(event), origin: resize ? { x: frame.w, y: frame.h } : { x: frame.x, y: frame.y }, carried: resize ? undefined : elementsInFrame(designRef.current, frame) });
  };
  const onHandleGrab = (event: ReactPointerEvent, wire: Wire, handle: CableHandle) => {
    const ends = wireEnds(designRef.current, wire);
    if (!ends) return;
    setActivePoint(handle.kind === "point" ? handle.index : null);
    begin({ type: "cable", id: wire.id, start: toWorld(event), origin: { x: handle.x, y: handle.y }, handle, ends });
  };
  const removePoint = (wire: Wire, index: number) => {
    const ends = wireEnds(designRef.current, wire);
    if (!ends) return;
    commit(setWirePoints(designRef.current, wire.id, removeCablePoint(ends.from, ends.to, wire.points, index)));
    setActivePoint(null);
  };
  const onMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const point = toWorld(event);
    setPointer(point);
    const gesture = drag.current;
    if (!gesture) return;
    if (gesture.type === "pan") {
      gesture.moved = true;
      setView(current => ({ ...current, x: gesture.origin.x + event.clientX - gesture.start.x, y: gesture.origin.y + event.clientY - gesture.start.y }));
      return;
    }
    const dx = point.x - gesture.start.x, dy = point.y - gesture.start.y;
    if (!gesture.moved && Math.hypot(dx, dy) * viewRef.current.k < 3) return;
    // the pointer is taken only once something is really dragged: a capture on the press would send a double click to the canvas
    if (!gesture.moved) svgRef.current?.setPointerCapture?.(event.pointerId);
    gesture.moved = true;
    let next = gesture.before;
    if (gesture.type === "element") next = moveElement(gesture.before, gesture.id, gesture.origin.x + dx, gesture.origin.y + dy);
    else if (gesture.type === "frame") {
      const frame = gesture.before.frames.find(item => item.id === gesture.id);
      if (frame) {
        const nx = snap(gesture.origin.x + dx), ny = snap(gesture.origin.y + dy);
        next = updateFrame(nudgeElements(gesture.before, gesture.carried ?? [], nx - frame.x, ny - frame.y), gesture.id, { x: nx, y: ny });
      }
    } else if (gesture.type === "resize") next = updateFrame(gesture.before, gesture.id, { w: gesture.origin.x + dx, h: gesture.origin.y + dy });
    else if (gesture.handle && gesture.ends) {
      const wire = gesture.before.wires.find(item => item.id === gesture.id);
      if (wire) next = setWirePoints(gesture.before, wire.id, dragCable(gesture.ends.from, gesture.ends.to, wire.points, gesture.handle, { x: gesture.origin.x + dx, y: gesture.origin.y + dy }));
      setActivePoint(gesture.handle.index);
    }
    designRef.current = next;
    setDesign(next);
  };
  const onUp = () => {
    const gesture = drag.current;
    drag.current = null;
    if (gesture && gesture.type !== "pan" && gesture.moved && designRef.current !== gesture.before) {
      past.current.push(gesture.before);
      if (past.current.length > HISTORY_LIMIT) past.current.shift();
      future.current = []; lastKey.current = null; touch();
    }
  };

  // ---- the keyboard ----
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const removeSelected = () => {
    const chosen = selectionRef.current;
    if (!chosen) return;
    if (chosen.kind === "element") commit(removeElement(designRef.current, chosen.id));
    else if (chosen.kind === "wire") commit(removeWire(designRef.current, chosen.id));
    else commit(removeFrame(designRef.current, chosen.id));
    select(null);
  };
  const duplicateSelected = (id: string) => { const copy = duplicateElement(designRef.current, id); if (copy) { commit(copy.design); select({ kind: "element", id: copy.id }); } };
  // The designers stay open (hidden) after they are visited: a hidden one must not answer the keys pressed in another menu.
  const viewActive = useViewActive();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!viewActive || isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase(), command = event.ctrlKey || event.metaKey;
      if (command && key === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
      if (command && key === "y") { event.preventDefault(); redo(); return; }
      if (key === "escape") {
        const gesture = drag.current;
        // Escape in the middle of a drag puts things back where they were
        if (gesture?.moved && gesture.type !== "pan") { drag.current = null; designRef.current = gesture.before; setDesign(gesture.before); setActivePoint(null); return; }
        cancel(); return;
      }
      if (key === "v") { setTool("select"); setWireFrom(null); return; }
      if (key === "w") { setTool("wire"); setPlace(null); return; }
      const move = viewKey(event);
      if (move === "fit") { fit(); return; }
      if (move) { setView(current => zoomView(current, move === "zoomIn" ? 1.25 : 0.8, size.current, MIN_ZOOM, MAX_ZOOM)); return; }
      const chosen = selectionRef.current;
      if (command && key === "d" && chosen?.kind === "element") { event.preventDefault(); duplicateSelected(chosen.id); return; }
      if ((key === "delete" || key === "backspace") && chosen) {
        event.preventDefault();
        const wire = chosen.kind === "wire" ? designRef.current.wires.find(item => item.id === chosen.id) : undefined;
        if (wire && activePoint !== null) removePoint(wire, activePoint); else removeSelected();
        return;
      }
      if (chosen?.kind === "element" && ["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(key)) {
        event.preventDefault();
        const distance = event.shiftKey ? GRID * 4 : GRID, dx = key === "arrowleft" ? -distance : key === "arrowright" ? distance : 0, dy = key === "arrowup" ? -distance : key === "arrowdown" ? distance : 0;
        commit(nudgeElements(designRef.current, [chosen.id], dx, dy), `nudge:${chosen.id}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- files, the example and what comes from elsewhere ----
  const download = (name: string, type: string, content: string) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    link.href = url; link.download = name; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const exportJson = () => { download("solar-design.json", "application/json", JSON.stringify(buildSolarDoc(designRef.current), null, 2)); say(t("elExported")); };
  const exportSvg = () => {
    const box = designBounds(designRef.current), node = svgRef.current;
    if (!box || !node) return;
    const clone = node.cloneNode(true) as SVGSVGElement;
    clone.querySelectorAll("[data-editor]").forEach(part => part.remove());
    clone.querySelector("g[data-world]")?.removeAttribute("transform");
    const margin = 40, width = box.maxX - box.minX + margin * 2, height = box.maxY - box.minY + margin * 2;
    clone.setAttribute("viewBox", `${box.minX - margin} ${box.minY - margin} ${width} ${height}`);
    clone.setAttribute("width", String(width)); clone.setAttribute("height", String(height));
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const background = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    background.setAttribute("x", String(box.minX - margin)); background.setAttribute("y", String(box.minY - margin));
    background.setAttribute("width", String(width)); background.setAttribute("height", String(height)); background.setAttribute("fill", "#060d13");
    clone.insertBefore(background, clone.firstChild);
    download("solar-design.svg", "image/svg+xml", new XMLSerializer().serializeToString(clone));
    say(t("elExported"));
  };
  const importJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = parseSolarDoc(JSON.parse(await file.text()));
      if (!parsed) { say(t("elImportBad")); return; }
      commit(parsed); select(null); window.setTimeout(fit, 0); say(t("elImported"));
    } catch { say(t("elImportBad")); }
    if (fileInput.current) fileInput.current.value = "";
  };
  const startNew = async (example: boolean) => {
    if (designRef.current.elements.length && !(await askConfirm(t("elClearConfirm"), t))) return;
    commit(example ? examplePreset(t) : emptyDesign()); select(null); setWireFrom(null);
    window.setTimeout(fit, 0);
  };
  const drawKnown = () => {
    const found = addEquipment(designRef.current, known, { node: t("sold_el_solar-node") });
    if (!found.added) { say(t("sold_nothing_known")); return; }
    commit(found.design); window.setTimeout(fit, 0); say(format(t("sold_drew_known"), [found.added]));
  };
  const drawRoof = () => {
    const found = addRoofArray(designRef.current, roofItems, t("sold_el_pv-array"));
    if (!found) { say(t("sold_no_roof")); return; }
    commit(found.design); select({ kind: "element", id: found.id }); window.setTimeout(fit, 0); say(format(t("sold_roof_added"), [roof.panels]));
  };

  // ---- what an element shows of the server ----
  const toneOfLive = (live: Live): keyof typeof TONE_COLOUR => {
    if (live.alarms.length) return "alarm";
    if (live.type === "node") return !live.seen ? "off" : live.stale ? "stale" : "on";
    return !live.found ? "off" : live.found.stale ? "stale" : "on";
  };
  const lineOfLive = (live: Live): string => {
    if (live.type === "node") return !live.seen ? "…" : t(live.stale ? "sold_node_silent" : "sold_node_seen");
    const reading = live.found?.reading;
    if (!reading) return "…";
    if (reading.kind === "inverter") return `${t(`solarMode_${reading.mode}`)} · ${formatPower(reading.pv_w)}`;
    return `${reading.soc_percent ?? "—"} % · ${reading.voltage_v !== undefined ? reading.voltage_v.toFixed(1) : "—"} V`;
  };

  const selectedElement = selection?.kind === "element" ? design.elements.find(element => element.id === selection.id) : undefined;
  const selectedWire = selection?.kind === "wire" ? design.wires.find(wire => wire.id === selection.id) : undefined;
  const selectedFrame = selection?.kind === "frame" ? design.frames.find(frame => frame.id === selection.id) : undefined;
  const fromElement = wireFrom ? design.elements.find(element => element.id === wireFrom.element) : undefined;
  const wireStart = fromElement ? portEnd(fromElement, wireFrom!.port) : undefined;
  const chosenDomain = fromElement ? portOf(fromElement, wireFrom!.port)?.domain : undefined;
  const refused = wireFrom && hoverPort ? canConnect(design, wireFrom, hoverPort) : undefined;

  // ---- drawing ----
  const colourOf = (wire: Wire) => DOMAIN_COLOUR[wireDomain(design, wire) ?? "ac"];
  const renderWire = (wire: Wire): ReactNode => {
    const domain = wireDomain(design, wire), chosen = selection?.kind === "wire" && selection.id === wire.id;
    const text = [wire.label, wire.link ? LINK_NAMES[wire.link] : "", wire.section_mm2 !== undefined ? `${wire.section_mm2} mm²` : ""].filter(Boolean).join(" · ");
    const endName = (id: string) => { const element = design.elements.find(item => item.id === id); return element ? nameOf(element) : "?"; };
    return <CableLine key={wire.id} label={`${t("sold_wire")}: ${endName(wire.from.element)} → ${endName(wire.to.element)}`} testId={`solar-${wire.id}`} route={wireRoute(design, wire)} colour={colourOf(wire)} chosen={chosen} text={text}
      width={domain === "comm" || domain === "parallel" || domain === "net" ? 1.6 : 2.6} dash={domain === "comm" ? "5 4" : domain === "parallel" ? "2 4" : domain === "net" ? "9 4" : undefined}
      onPick={() => { select({ kind: "wire", id: wire.id }); setPanel("properties"); }} />;
  };
  const renderHandles = (): ReactNode => {
    if (!selectedWire) return null;
    const ends = wireEnds(design, selectedWire);
    if (!ends) return null;
    return <CableHandles testId={`solar-handle-${selectedWire.id}`} handles={cableHandles(ends.from, ends.to, selectedWire.points)} colour={colourOf(selectedWire)} titles={{ point: t("sold_point_move"), add: t("sold_point_add") }}
      onGrab={(event, handle) => onHandleGrab(event, selectedWire, handle)} onRemove={index => removePoint(selectedWire, index)}
      onNudge={(handle, dx, dy) => {
        commit(setWirePoints(designRef.current, selectedWire.id, dragCable(ends.from, ends.to, selectedWire.points, handle, { x: handle.x + dx, y: handle.y + dy })), `cable:${selectedWire.id}:${handle.index}`);
        setActivePoint(handle.index);
      }} />;
  };
  const connected = new Set<string>();
  for (const wire of design.wires) { connected.add(`${wire.from.element}/${wire.from.port}`); connected.add(`${wire.to.element}/${wire.to.port}`); }
  const renderElement = (element: Element): ReactNode => {
    const def = kindDef(element.kind);
    if (!def) return null;
    const chosen = selection?.kind === "element" && selection.id === element.id, full = nameOf(element), name = full.length > 20 ? `${full.slice(0, 19)}…` : full, summary = summaryOf(element);
    const live = liveOf(element, liveData), tone = live ? toneOfLive(live) : "off";
    const bus = element.kind === "busbar-ac" || element.kind === "busbar-dc";
    return <g key={element.id} data-testid={`solar-${element.id}`} transform={`translate(${element.x} ${element.y})`} style={{ cursor: "grab" }} onPointerDown={event => onElementDown(event, element)}
      tabIndex={0} role="button" aria-label={full} aria-current={chosen || undefined}
      onKeyDown={event => { if (event.key !== "Enter" && event.key !== " ") return; event.preventDefault(); event.stopPropagation(); select({ kind: "element", id: element.id }); setPanel("properties"); }}>
      <SolarBody kind={element.kind} selected={chosen} tone={toneOf.get(element.id)} />
      <text x={def.w / 2} y={bus ? -6 : def.h + 13} textAnchor="middle" fontSize={11} fontWeight={700} fill="#e2eef2" fontFamily='"Space Grotesk", "Segoe UI", system-ui, sans-serif' stroke="#060d13" strokeWidth={3} paintOrder="stroke">{name}<title>{full}</title></text>
      {!bus && summary && <text x={def.w / 2} y={def.h + 25} textAnchor="middle" fontSize={9.5} fill="#8fb3bc" fontFamily='"DM Mono", ui-monospace, Consolas, monospace' stroke="#060d13" strokeWidth={3} paintOrder="stroke">{summary}</text>}
      {live && <g transform={`translate(${def.w / 2} -10)`}><rect x={-60} y={-14} width={120} height={16} rx={8} fill="#04121a" stroke={TONE_COLOUR[tone]} /><text y={-2} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={TONE_COLOUR[tone]} fontFamily='"DM Mono", ui-monospace, Consolas, monospace'>{lineOfLive(live)}{live.alarms.length ? ` · !${live.alarms.length}` : ""}</text></g>}
    </g>;
  };
  const renderPorts = (element: Element): ReactNode => {
    const def = kindDef(element.kind);
    if (!def) return null;
    return def.ports.map(port => {
      const at = portEnd(element, port.id)!, ref: PortRef = { element: element.id, port: port.id }, key = `${element.id}/${port.id}`;
      const hovered = hoverPort?.element === element.id && hoverPort.port === port.id, starting = wireFrom?.element === element.id && wireFrom.port === port.id;
      const candidate = wireFrom && !starting ? canConnect(design, wireFrom, ref) === undefined : false;
      return <g key={key} data-editor="port" data-testid={`port-${key}`} onPointerDown={event => onPortDown(event, ref)} onPointerUp={event => onPortUp(event, ref)} onPointerEnter={() => setHoverPort(ref)} onPointerLeave={() => setHoverPort(current => current && current.element === ref.element && current.port === ref.port ? null : current)} style={{ cursor: "crosshair" }} opacity={chosenDomain && port.domain !== chosenDomain ? 0.25 : 1}>
        <circle cx={at.x} cy={at.y} r={11} fill="transparent" />
        <circle cx={at.x} cy={at.y} r={hovered || starting ? 7 : candidate ? 6 : 4.5} fill={connected.has(key) || starting ? DOMAIN_COLOUR[port.domain] : "#060d13"} stroke={candidate ? "#ffffff" : DOMAIN_COLOUR[port.domain]} strokeWidth={candidate ? 2 : 1.6} />
        <title>{t(`sold_d_${port.domain}`)}</title>
      </g>;
    });
  };
  const renderFrame = (frame: Frame): ReactNode => {
    const colour = FRAME_COLOURS[frame.colour], chosen = selection?.kind === "frame" && selection.id === frame.id;
    return <g key={frame.id}>
      <rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} rx={12} fill={colour} fillOpacity={0.05} stroke={colour} strokeOpacity={chosen ? 1 : 0.55} strokeWidth={chosen ? 2.4 : 1.4} strokeDasharray="8 5" />
      <rect x={frame.x} y={frame.y} width={Math.max(60, frame.w)} height={26} rx={12} fill={colour} fillOpacity={0.14} style={{ cursor: "grab" }} onPointerDown={event => onFrameDown(event, frame, false)} />
      <text x={frame.x + 12} y={frame.y + 17} fontSize={12} fontWeight={700} fill={colour} fontFamily='"Space Grotesk", system-ui, sans-serif' pointerEvents="none">{frame.name || t("elFrame")}</text>
      <g data-editor="handle"><rect x={frame.x + frame.w - 14} y={frame.y + frame.h - 14} width={14} height={14} rx={3} fill={colour} fillOpacity={chosen ? 0.9 : 0.4} style={{ cursor: "nwse-resize" }} onPointerDown={event => onFrameDown(event, frame, true)} /></g>
    </g>;
  };

  // ---- the panels ----
  const choiceText = (value: string) => BRANDS[value] ?? t(`sold_v_${value}`);
  const propField = (element: Element, prop: PropDef): ReactNode => {
    const value = element.props[prop.key], title = t(`sold_p_${prop.key}`);
    if (prop.type === "number") return <label key={prop.key}>{title}<input type="number" name={prop.key} min={prop.min} max={prop.max} step={prop.step ?? 1} value={typeof value === "number" ? value : 0} onChange={event => { const next = Number(event.target.value); if (event.target.value !== "" && Number.isFinite(next)) commit(setProp(designRef.current, element.id, prop.key, next), `prop:${element.id}:${prop.key}`); }} /></label>;
    if (prop.type === "choice") return <label key={prop.key}>{title}<select name={prop.key} value={String(value)} onChange={event => commit(setProp(designRef.current, element.id, prop.key, event.target.value))}>{prop.choices.map(choice => <option key={choice} value={choice}>{choiceText(choice)}</option>)}</select></label>;
    const isNode = prop.key === "node_id";
    return <label key={prop.key}>{title}<input type="text" name={prop.key} maxLength={prop.max} value={String(value ?? "")} list={isNode ? "solar-node-ids" : undefined} onChange={event => commit(setProp(designRef.current, element.id, prop.key, isNode ? event.target.value.trim().toLowerCase() : event.target.value), `prop:${element.id}:${prop.key}`)} /></label>;
  };
  const alarmList = (live: Live): ReactNode => live.alarms.length > 0 && <div className="sd-alarms"><p>{format(t("sold_alarms"), [live.alarms.length])}</p><ul>{live.alarms.slice(0, 5).map((alarm, index) => <li key={`${alarm.code}-${index}`}>{t(`alarm_${alarm.code}`)}</li>)}</ul></div>;
  const liveCard = (element: Element): ReactNode => {
    const live = liveOf(element, liveData);
    if (!live) return null;
    const rows: Array<[string, string]> = [];
    let state: string, buttons: Array<[string, MenuView, string?]>;
    if (live.type === "node") {
      state = !live.seen ? "sold_node_never" : live.stale ? "sold_node_silent" : "sold_node_seen";
      const screen = kindDef(element.kind)?.node === "screen";
      buttons = screen ? [["sold_open_screen", "hmi"], ["sold_open_alarms", "alarms"]] : [["sold_open_inverters", "inverters"], ["sold_open_charts", "batteries"], ["sold_open_alarms", "alarms"]];
    } else {
      const found = live.found;
      state = found ? (found.example ? "sold_example" : found.stale ? "sold_stale" : "sold_reporting") : live.declared ? "sold_waiting" : "sold_unknown";
      const reading = found?.reading;
      if (reading?.kind === "inverter") rows.push([t("solarPv"), formatPower(reading.pv_w)], [t("solarLoad"), formatPower(reading.out_w)], [t("solarBattery"), `${reading.battery_percent} % · ${reading.battery_v.toFixed(1)} V`]);
      if (reading?.kind === "battery") rows.push([t("solarSoc"), `${reading.soc_percent ?? "—"} %`], [t("sold_p_voltage_v"), reading.voltage_v !== undefined ? reading.voltage_v.toFixed(2) : "—"], [t("sold_t_battery"), reading.energy_kwh !== undefined ? `${reading.energy_kwh.toFixed(1)} kWh` : "—"]);
      buttons = [["sold_open_charts", kindDef(element.kind)?.solar === "battery" ? "batteries" : "inverters", element.bind?.solar], ["sold_open_alarms", "alarms"]];
    }
    return <div className={`sd-live ${toneOfLive(live)}`}>
      <h4>{t("sold_live")}</h4>
      <p className="sd-state">{t(state)}</p>
      {live.type === "node" && live.health?.firmware && <p className="ed-note">{format(t("sold_firmware"), [live.health.firmware])}</p>}
      {live.type === "node" && <p className="ed-note">{format(t("sold_node_reads"), [live.reads])}</p>}
      {rows.length > 0 && <dl>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
      {alarmList(live)}
      {open && <div className="sd-links">{buttons.map(([text, target, focus]) => <button type="button" key={`${text}-${target}`} data-goto={target} onClick={() => open(target, focus)}>{t(text)}</button>)}</div>}
    </div>;
  };
  const elsewhere = (element: Element): ReactNode => {
    const found = crossReferences(element, others);
    if (!found.length) return null;
    return <div className="sd-links"><p className="ed-note">{t("sold_also")}</p>{found.map(item => <button type="button" key={item.view} data-goto={item.view} onClick={() => open?.(item.view)}>{t(item.view)}: {item.names.join(", ")}</button>)}</div>;
  };
  const bindField = (element: Element): ReactNode => {
    const wanted = kindDef(element.kind)?.solar;
    if (!wanted) return null;
    const choices = known.filter(item => item.kind === wanted), current = element.bind?.solar ?? "";
    return <label>{t("sold_bind")}<select name="bind" value={current} onChange={event => commit(setBinding(designRef.current, element.id, event.target.value ? { solar: event.target.value } : undefined))}>
      <option value="">{t("elBindNone")}</option>
      {current && !choices.some(item => item.key === current) && <option value={current}>{current}</option>}
      {choices.map(item => <option key={item.key} value={item.key}>{item.name} ({item.key})</option>)}
    </select></label>;
  };
  const elementPanel = (element: Element): ReactNode => {
    const def = kindDef(element.kind)!;
    return <div className="ed-form">
      <h4><span style={{ color: CATEGORY_COLOUR[def.category] }}>●</span> {label(element.kind)}</h4>
      <label>{t("elName")}<input type="text" name="name" maxLength={60} value={element.name} placeholder={label(element.kind)} onChange={event => commit(renameElement(designRef.current, element.id, event.target.value), `name:${element.id}`)} /></label>
      {bindField(element)}
      {def.props.map(prop => propField(element, prop))}
      {liveCard(element)}
      {elsewhere(element)}
      <div className="ed-actions"><button type="button" onClick={() => duplicateSelected(element.id)}>{t("elDuplicate")}</button><button type="button" className="danger" onClick={removeSelected}>{t("elDelete")}</button></div>
    </div>;
  };
  const wirePanel = (wire: Wire): ReactNode => {
    const from = design.elements.find(element => element.id === wire.from.element), to = design.elements.find(element => element.id === wire.to.element);
    const domain = wireDomain(design, wire) ?? "ac", links = linksOf(domain), power = domain === "pv" || domain === "dc" || domain === "ac";
    return <div className="ed-form">
      <h4><span style={{ color: DOMAIN_COLOUR[domain] }}>●</span> {t("sold_wire")}: {t(`sold_d_${domain}`)}</h4>
      <p className="ed-note">{from ? nameOf(from) : "?"} → {to ? nameOf(to) : "?"}</p>
      {links.length > 0 && <label>{t("sold_link")}<select name="link" value={wire.link ?? ""} onChange={event => commit(updateWire(designRef.current, wire.id, { link: event.target.value as Link | "" }))}><option value="">{t("elBindNone")}</option>{links.map(link => <option key={link} value={link}>{LINK_NAMES[link]}</option>)}</select></label>}
      {power && <label>{t("elWireSection")}<input type="number" name="section" min={0.1} max={400} step={0.5} value={wire.section_mm2 ?? ""} placeholder="—" onChange={event => commit(updateWire(designRef.current, wire.id, { section_mm2: event.target.value === "" ? null : Number(event.target.value) }), `sec:${wire.id}`)} /></label>}
      <label>{t("elWireLength")}<input type="number" name="length" min={0} max={5000} step={0.5} value={wire.length_m ?? ""} placeholder="—" onChange={event => commit(updateWire(designRef.current, wire.id, { length_m: event.target.value === "" ? null : Number(event.target.value) }), `len:${wire.id}`)} /></label>
      <label>{t("elWireLabel")}<input type="text" name="label" maxLength={40} value={wire.label ?? ""} onChange={event => commit(updateWire(designRef.current, wire.id, { label: event.target.value }), `lab:${wire.id}`)} /></label>
      <p className="ed-note">{format(t("sold_points"), [wire.points?.length ?? 0])}</p>
      <p className="ed-note">{t("sold_cable_hint")}</p>
      <div className="ed-actions">
        <button type="button" data-action="auto-route" disabled={!wire.points} onClick={() => { commit(setWirePoints(designRef.current, wire.id, undefined)); setActivePoint(null); }}>{t("sold_auto_route")}</button>
        <button type="button" className="danger" onClick={removeSelected}>{t("elDelete")}</button>
      </div>
    </div>;
  };
  const framePanel = (frame: Frame): ReactNode => <div className="ed-form">
    <h4>{t("elFrame")}</h4>
    <label>{t("elName")}<input type="text" name="name" maxLength={60} value={frame.name} onChange={event => commit(updateFrame(designRef.current, frame.id, { name: event.target.value }), `frame:${frame.id}`)} /></label>
    <div className="ed-swatches" role="radiogroup" aria-label={t("elFrameColour")}>{(Object.keys(FRAME_COLOURS) as FrameColour[]).map(colour => <button type="button" key={colour} role="radio" aria-checked={frame.colour === colour} className={frame.colour === colour ? "on" : ""} style={{ background: FRAME_COLOURS[colour] }} onClick={() => commit(updateFrame(designRef.current, frame.id, { colour }))} title={colour} />)}</div>
    <div className="ed-actions"><button type="button" className="danger" onClick={removeSelected}>{t("elDelete")}</button></div>
  </div>;
  const totalsPanel = (): ReactNode => {
    const totals = analysis.totals;
    return <div className="ed-totals">
      <h4>{t("elTotals")}</h4>
      <dl>
        <dt>{t("sold_t_panels")}</dt><dd>{totals.panels}</dd><dt>{t("sold_t_pv")}</dt><dd>{(totals.pv_wp / 1000).toFixed(2)} kWp</dd>
        <dt>{t("sold_t_inverters")}</dt><dd>{totals.inverters} · {(totals.inverter_w / 1000).toFixed(1)} kW</dd><dt>{t("sold_t_battery")}</dt><dd>{totals.battery_kwh.toFixed(1)} kWh</dd>
      </dl>
      {missing.length > 0 && <div className="sd-links"><p className="ed-note">{format(t("sold_missing"), [missing.length])}</p><button type="button" data-action="draw-known" onClick={drawKnown}>{t("sold_draw_known")}</button></div>}
      {roof.panels > 0 && <div className="sd-links"><button type="button" data-action="draw-roof" onClick={drawRoof}>{t("sold_draw_roof")} ({roof.panels})</button></div>}
      <p className="ed-note">{t("sold_disclaimer")}</p>
    </div>;
  };
  const issueText = (issue: Issue): string => format(t(`sold_i_${issue.code}`), issue.args);
  const focusIssue = (issue: Issue) => {
    if (issue.wire) select({ kind: "wire", id: issue.wire });
    else if (issue.element) select({ kind: "element", id: issue.element });
    setPanel("properties");
  };
  const paletteItem = (kind: string): ReactNode => <button type="button" key={kind} data-kind={kind} aria-pressed={place === kind} className={`ed-item ${place === kind ? "on" : ""}`} draggable onDragStart={event => { event.dataTransfer.setData("text/armor-kind", kind); event.dataTransfer.effectAllowed = "copy"; }}
    onClick={() => { setPlace(current => current === kind ? null : kind); setTool("select"); setWireFrom(null); say(t("elPlaceHint")); }} title={label(kind)}><SolarSwatch kind={kind} size={30} /><span>{label(kind)}</span></button>;

  return <section className="electrical-designer solar-designer">
    <header className="ed-head" data-tour="sol-head">
      <MenuTitle kind="drawSolar"><p className="eyebrow">{t("solarDesigner")}</p><h2>{t("solarDesignerTitle")}</h2><p className="muted">{t("solarDesignerHelp")}</p></MenuTitle>
      <span className={`ed-status ${status}`} title={status === "offline" ? t("sold_old_server") : undefined}>{status === "saved" ? t("elSaved") : status === "saving" ? t("elSaving") : status === "offline" ? t("elOffline") : ""}</span>
    </header>
    <div className="ed-layout">
      <aside data-tour="sol-palette" className="ed-palette" aria-label={t("elPalette")}>
        <h3>{t("elPalette")}</h3>
        {CATEGORY_ORDER.map(category => <details key={category} open={category !== "protection" && category !== "load"}>
          <summary style={{ borderColor: CATEGORY_COLOUR[category] }}><span style={{ background: CATEGORY_COLOUR[category] }} />{t(`sold_c_${category}`)}</summary>
          <div className="ed-items">{kindsIn(category).map(def => paletteItem(def.kind))}</div>
        </details>)}
      </aside>
      <div className="ed-main">
        <div className="ed-toolbar" role="toolbar" data-tour="sol-toolbar">
          <div className="ed-group" role="group" aria-label={t("nd_group_edit")}>
            <button type="button" aria-pressed={tool === "select" && !place} className={tool === "select" && !place ? "on" : ""} onClick={() => { setTool("select"); setPlace(null); setWireFrom(null); }} title={`${t("elToolSelect")} (V)`} aria-label={t("elToolSelect")}>↖</button>
            <button type="button" aria-pressed={tool === "wire"} className={tool === "wire" ? "on" : ""} onClick={() => { setTool("wire"); setPlace(null); say(t("elWiringHint")); }} title={`${t("elToolWire")} (W)`} aria-label={t("elToolWire")}>⌁</button>
            <button type="button" data-action="frame" title={t("elToolFrame")} aria-label={t("elToolFrame")} onClick={() => { const added = addFrame(designRef.current, snap((-view.x + 80) / view.k), snap((-view.y + 80) / view.k)); if (added) { commit(added.design); select({ kind: "frame", id: added.id }); } }}>▭</button>
            <button type="button" data-action="undo" onClick={undo} disabled={!past.current.length} title={`${t("elUndo")} (Ctrl+Z)`} aria-label={t("elUndo")}>↶</button>
            <button type="button" data-action="redo" onClick={redo} disabled={!future.current.length} title={`${t("elRedo")} (Ctrl+Y)`} aria-label={t("elRedo")}>↷</button>
            <button type="button" onClick={fit} title={t("elFit")} aria-label={t("elFit")}>⤢</button>
          </div>
          <div className="ed-group" role="group" aria-label={t("nd_group_design")}>
            <button type="button" data-action="new" onClick={() => void startNew(false)} title={t("elNew")} aria-label={t("elNew")}>▢</button>
            <button type="button" data-action="example" onClick={() => void startNew(true)} title={t("sold_load_example")} aria-label={t("sold_load_example")}>☀</button>
            <button type="button" onClick={drawKnown} title={t("sold_draw_known")} aria-label={t("sold_draw_known")}>⛶</button>
            <button type="button" onClick={drawRoof} title={t("sold_draw_roof")} aria-label={t("sold_draw_roof")}>⌂</button>
          </div>
          <div className="ed-group" role="group" aria-label={t("nd_group_files")}>
            {openVersions && <button type="button" onClick={openVersions} title={t("sold_versions")} aria-label={t("sold_versions")}>↺</button>}
            <button type="button" onClick={exportJson} title={t("elExportJson")} aria-label={t("elExportJson")}>{"{ }"}</button>
            <button type="button" onClick={exportSvg} disabled={!design.elements.length && !design.frames.length} title={t("elExportSvg")} aria-label={t("elExportSvg")}>◫</button>
            <button type="button" onClick={() => fileInput.current?.click()} title={t("elImport")} aria-label={t("elImport")}>⇪</button>
            <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={event => void importJson(event.target.files?.[0])} />
          </div>
          <span className="grow" />
          <button type="button" className={`ed-badge ${errors ? "bad" : warnings ? "warn" : "ok"}`} onClick={() => setPanel("checks")}>{errors} {t("elIssueErrors")} · {warnings} {t("elIssueWarnings")}</button>
        </div>
        <div data-tour="sol-canvas" ref={canvas} className="ed-canvas" onDragOver={event => { if (event.dataTransfer.types.includes("text/armor-kind")) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; } }}
          onDrop={event => { const kind = event.dataTransfer.getData("text/armor-kind"); if (kind) { event.preventDefault(); placeAt(kind, toWorld(event), false); } }} onContextMenu={event => event.preventDefault()}>
          <svg ref={svgRef} width="100%" height="100%" className={`ed-svg ${place ? "placing" : ""} ${tool === "wire" || wireFrom ? "wiring" : ""}`} onPointerDown={onBackgroundDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <defs>
              <pattern id="sol-grid" width={GRID * view.k} height={GRID * view.k} patternUnits="userSpaceOnUse" x={view.x} y={view.y}><path d={`M ${GRID * view.k} 0 L 0 0 0 ${GRID * view.k}`} fill="none" stroke="#0f2f3a" strokeWidth={1} /></pattern>
            </defs>
            <rect data-editor="grid" width="100%" height="100%" fill="#060d13" />
            <rect data-editor="grid" width="100%" height="100%" fill="url(#sol-grid)" />
            <g data-world="" transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
              {design.frames.map(renderFrame)}
              {design.wires.map(renderWire)}
              {design.elements.map(renderElement)}
              <g data-editor="ports">{design.elements.map(renderPorts)}</g>
              {renderHandles()}
              {wireFrom && wireStart && pointer && <line data-editor="draft" x1={wireStart.x} y1={wireStart.y} x2={pointer.x} y2={pointer.y} stroke={chosenDomain ? DOMAIN_COLOUR[chosenDomain] : "#fff"} strokeWidth={2} strokeDasharray="6 4" pointerEvents="none" />}
              {place && pointer && (() => { const def = kindDef(place)!; return <rect data-editor="ghost" x={snap(pointer.x - def.w / 2)} y={snap(pointer.y - def.h / 2)} width={def.w} height={def.h} rx={8} fill={CATEGORY_COLOUR[def.category]} fillOpacity={0.18} stroke={CATEGORY_COLOUR[def.category]} strokeDasharray="5 4" pointerEvents="none" />; })()}
            </g>
          </svg>
          {(notice || refused) && <p className="ed-notice" role="status">{refused ? t(`sold_err_${refused}`) : notice}</p>}
          {!design.elements.length && !design.frames.length && <div className="ed-empty"><p>{t("elPlaceHint")}</p><button type="button" onClick={() => void startNew(true)}>{t("sold_load_example")}</button></div>}
          <p className="ed-keys">{t("elKeys")}</p>
        </div>
      </div>
      <aside className="ed-side" data-tour="sol-side">
        <div className="ed-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={panel === "properties"} className={panel === "properties" ? "on" : ""} onClick={() => setPanel("properties")}>{t("elInspector")}</button>
          <button type="button" role="tab" aria-selected={panel === "checks"} className={panel === "checks" ? "on" : ""} onClick={() => setPanel("checks")}>{t("elChecks")} <b className={errors ? "bad" : warnings ? "warn" : ""}>{analysis.issues.length}</b></button>
          <button type="button" role="tab" data-tab="estimate" aria-selected={panel === "estimate"} className={panel === "estimate" ? "on" : ""} onClick={() => setPanel("estimate")}>{t("soles_tab")}</button>
        </div>
        {panel === "estimate" ? <EstimatePanel t={t} origin={origin} design={design} commit={commit} pick={id => { select({ kind: "element", id }); setPanel("properties"); }} />
          : panel === "properties" ? (selectedElement ? elementPanel(selectedElement) : selectedWire ? wirePanel(selectedWire) : selectedFrame ? framePanel(selectedFrame) : totalsPanel())
          : <div className="ed-issues">{analysis.issues.length === 0 ? <p className="ed-note">{t("elNoIssues")}</p> : analysis.issues.map((issue, index) => <button type="button" key={`${issue.code}-${index}`} className={`ed-issue ${issue.level}`} onClick={() => focusIssue(issue)}><i />{issueText(issue)}</button>)}<p className="ed-note">{t("sold_disclaimer")}</p></div>}
        <datalist id="solar-node-ids">{[...new Set([...known.map(item => item.node), ...health.filter(item => item.family === "solar" || item.family === "hmi").map(item => item.node_id)])].sort().map(id => <option key={id} value={id} />)}</datalist>
      </aside>
    </div>
  </section>;
}

/**
 * The Alarm Designer: draw the house's alarm (the panels, the sensors of the doors and windows, the motion, smoke and flood detectors, the sirens, the keypads and the supply that feeds them),
 * join their ports with links, group them in rooms or floors, tie a drawn panel to a real panel and a drawn sensor to one of its zones, and read what the checks say. Tied elements show
 * live what their panel reports (a zone that is open, a panel that is guarding or sounding). This component owns the editing session (tools, selection, undo and redo, zoom and pan,
 * the keyboard); the model, the operations, the checks and the storage of the drawing are in ./alarm.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { CableHandles, CableLine, CableNotes } from "./cable/Cable";
import { cableHandles, dragCable, removeCablePoint, type CableHandle } from "./cable/geometry";
import type { WireEnds } from "./cable/wire";
import { useViewActive } from "./viewSlots";
import { NumberDraft } from "./components/NumberDraft";
import { askConfirm } from "./askConfirm";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { FRAME_COLOURS, type FrameColour } from "./electrical/model";
import { analyse, type Issue } from "./alarm/analysis";
import {
  CATEGORY_COLOUR, CATEGORY_ORDER, GRID, KINDS, MEDIUM_COLOUR, designBounds, kindDef, kindsIn, portOf, portPosition, portsOf, rotationOf, sizeOf, snap, summaryOf, wireEnds, wirePath,
  type Design, type Element, type Frame, type PortDef, type PortRef, type PropDef, type Wire,
} from "./alarm/model";
import {
  addElement, addFrame, canConnect, connect, duplicateElement, elementsInFrame, moveElement, nudgeElements, removeElement, removeFrame, removeWire, renameElement,
  replaceKind, rotateElement, setBinding, setProp, setWirePoints, updateFrame, updateWire, type ConnectError,
} from "./alarm/ops";
import { drawPanels, emptyDesign, housePreset } from "./alarm/presets";
import { TEMPLATES, designFromTemplate } from "./alarm/templates";
import { usePrefs } from "./prefs";
import { buildAlarmDoc, parseAlarmDoc } from "./alarm/sync";
import { ElementBody, KindSwatch } from "./alarm/symbols";
import type { SyncStatus } from "./alarm/useAlarmDesignSync";
import type { AlarmNodes, AlarmNodeView } from "./api";
import "./electrical/electrical.css";
import "./electrical/group.css";
import { MenuTitle } from "./menuLogos";
import { isTypingTarget, viewKey, zoomView } from "./designerKeys";

type Props = {
  t: (key: string) => string;
  design: Design; setDesign: (next: Design) => void; status: SyncStatus;
  /** What the panels report: the drawing is compared with it, can draw what they have, and shows their state live. */
  panels: AlarmNodes | null;
  /** The versions the server keeps of the drawing. */
  openVersions?: () => void;
  /** The Alarm panels menu: from a tied panel the person can go and see (and command) the real one. */
  openPanels?: () => void;
  /** The editor of the arming modes (Away, Home, Night); offered as a tab of the side panel when the console has it. */
  modesPanel?: ReactNode;
};
type Selection = { kind: "element" | "wire" | "frame"; id: string } | null;
type Tool = "select" | "wire";
type View = { x: number; y: number; k: number };
type Point = { x: number; y: number };

const HISTORY_LIMIT = 100, COALESCE_MS = 800, MIN_ZOOM = 0.15, MAX_ZOOM = 3;
const format = (template: string, args: ReadonlyArray<string | number>): string => template.replace(/\{(\d+)\}/g, (_match, index: string) => String(args[Number(index)] ?? ""));

export function AlarmDesigner({ t, design, setDesign, status, panels, openVersions, openPanels, modesPanel }: Props) {
  const aids = usePrefs().designAids;
  const [tool, setTool] = useState<Tool>("select");
  const [place, setPlace] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [wireFrom, setWireFrom] = useState<PortRef | null>(null);
  const [hoverPort, setHoverPort] = useState<PortRef | null>(null);
  const [pointer, setPointer] = useState<Point | null>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, k: 1 });
  const [panel, setPanel] = useState<"properties" | "checks" | "modes">("properties");
  const [notice, setNotice] = useState("");
  const [, setVersion] = useState(0);
  const canvas = useRef<HTMLDivElement>(null), svgRef = useRef<SVGSVGElement>(null), fileInput = useRef<HTMLInputElement>(null);
  const designRef = useRef(design), viewRef = useRef(view);
  designRef.current = design; viewRef.current = view;
  const past = useRef<Design[]>([]), future = useRef<Design[]>([]), lastKey = useRef<{ key: string; at: number } | null>(null);
  const drag = useRef<null | { type: "element" | "frame" | "resize" | "pan" | "cable"; id: string; start: Point; origin: Point; before: Design; moved: boolean; carried?: string[]; handle?: CableHandle; ends?: WireEnds }>(null);
  // the point of a cable that was last touched: Delete takes that one away instead of the whole cable
  const [activePoint, setActivePoint] = useState<{ wire: string; index: number } | null>(null);
  const activePointRef = useRef(activePoint);
  activePointRef.current = activePoint;
  const fitted = useRef(false);
  const label = (kind: string) => t(`adk_${kind.replace(/-/g, "_")}`);

  // ---- what the panels report ----
  const nodes = useMemo<readonly AlarmNodeView[]>(() => panels?.nodes ?? [], [panels]);
  const live = useMemo(() => panels ? { nodes } : undefined, [panels, nodes]);
  const nodeById = useMemo(() => new Map(nodes.map(node => [node.node_id, node])), [nodes]);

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
  const undo = () => { const previous = past.current.pop(); if (!previous) return; future.current.push(designRef.current); designRef.current = previous; lastKey.current = null; setDesign(previous); reselect(previous); touch(); };
  const redo = () => { const next = future.current.pop(); if (!next) return; past.current.push(designRef.current); designRef.current = next; lastKey.current = null; setDesign(next); reselect(next); touch(); };
  const reselect = (current: Design) => setSelection(item => !item ? item : (item.kind === "element" ? current.elements.some(e => e.id === item.id) : item.kind === "wire" ? current.wires.some(w => w.id === item.id) : current.frames.some(f => f.id === item.id)) ? item : null);

  // ---- what the checks say ----
  const analysis = useMemo(() => analyse(design, live), [design, live]);
  const toneOf = useMemo(() => {
    const tones = new Map<string, "warn" | "bad">();
    for (const issue of analysis.issues) if (issue.element && issue.level !== "info") { if (issue.level === "error") tones.set(issue.element, "bad"); else if (!tones.has(issue.element)) tones.set(issue.element, "warn"); }
    return tones;
  }, [analysis]);
  const errors = analysis.issues.filter(issue => issue.level === "error").length, warnings = analysis.issues.filter(issue => issue.level === "warn").length;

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

  // ---- placing, linking ----
  const say = (text: string) => setNotice(text);
  const placeAt = (kind: string, point: Point, keep: boolean) => {
    const def = kindDef(kind);
    if (!def) return;
    const added = addElement(designRef.current, kind, point.x - def.w / 2, point.y - def.h / 2);
    if (!added) { say(t("aderr_too_many")); return; }
    commit(added.design);
    setSelection({ kind: "element", id: added.id });
    if (!keep) setPlace(null);
  };
  const finishWire = (target: PortRef) => {
    if (!wireFrom) return;
    if (wireFrom.element === target.element && wireFrom.port === target.port) return;
    const result = connect(designRef.current, wireFrom, target);
    if (!result.ok) { say(t(`aderr_${result.error}`)); return; }
    commit(result.design);
    setSelection({ kind: "wire", id: result.id });
    setWireFrom(null); setNotice("");
  };
  // a cable half drawn is let go when the piece it comes out of is deleted or undone
  useEffect(() => {
    if (wireFrom && !design.elements.some(element => element.id === wireFrom.element)) { setWireFrom(null); setNotice(""); }
  }, [design, wireFrom]);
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

  // ---- pointer on the canvas ----
  const onBackgroundDown = (event: ReactPointerEvent<SVGElement>) => {
    if (event.button === 1 || event.button === 2 || event.button === 0) {
      const point = toWorld(event);
      if (event.button === 0 && place) { placeAt(place, point, event.shiftKey); return; }
      if (event.button === 0 && wireFrom) { setWireFrom(null); setNotice(""); return; }
      if (event.button === 0 && tool === "select") setSelection(null);
      drag.current = { type: "pan", id: "", start: { x: event.clientX, y: event.clientY }, origin: { x: viewRef.current.x, y: viewRef.current.y }, before: designRef.current, moved: false };
      (event.currentTarget as SVGElement).setPointerCapture?.(event.pointerId);
    }
  };
  const onElementDown = (event: ReactPointerEvent, element: Element) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (place) return;
    setSelection({ kind: "element", id: element.id });
    if (wireFrom) return;
    const point = toWorld(event);
    drag.current = { type: "element", id: element.id, start: point, origin: { x: element.x, y: element.y }, before: designRef.current, moved: false };
    svgRef.current?.setPointerCapture?.(event.pointerId);
  };
  const onFrameDown = (event: ReactPointerEvent, frame: Frame, resize: boolean) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    setSelection({ kind: "frame", id: frame.id });
    const point = toWorld(event);
    drag.current = { type: resize ? "resize" : "frame", id: frame.id, start: point, origin: resize ? { x: frame.w, y: frame.h } : { x: frame.x, y: frame.y }, before: designRef.current, moved: false, carried: resize ? undefined : elementsInFrame(designRef.current, frame) };
    svgRef.current?.setPointerCapture?.(event.pointerId);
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
    gesture.moved = true;
    // the handle of a wire takes the pointer only once it is really dragged: a capture on the press would send its double click to the canvas
    if (gesture.type === "cable") svgRef.current?.setPointerCapture?.(event.pointerId);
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
      setActivePoint({ wire: gesture.id, index: gesture.handle.index });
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
  const zoomBy = (factor: number) => setView(current => zoomView(current, factor, size.current, MIN_ZOOM, MAX_ZOOM));
  const duplicateSelected = (id: string) => { const copy = duplicateElement(designRef.current, id); if (copy) { commit(copy.design); setSelection({ kind: "element", id: copy.id }); } };
  // The designers stay open (hidden) after they are visited: a hidden one must not answer the keys pressed in another menu - it moved, deleted and undid things nobody saw, and saved them.
  const viewActive = useViewActive();
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!viewActive) return;
      if (isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
      if ((event.ctrlKey || event.metaKey) && key === "y") { event.preventDefault(); redo(); return; }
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
      if (move) { zoomBy(move === "zoomIn" ? 1.25 : 0.8); return; }
      const chosen = selectionRef.current;
      if ((event.ctrlKey || event.metaKey) && key === "d" && chosen?.kind === "element") { event.preventDefault(); duplicateSelected(chosen.id); return; }
      if (!chosen) return;
      if (key === "r" && chosen.kind === "element") { commit(rotateElement(designRef.current, chosen.id)); return; }
      if (key === "delete" || key === "backspace") { event.preventDefault(); removePointOrSelected(); return; }
      if (chosen.kind === "element" && ["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(key)) {
        event.preventDefault();
        const step = event.shiftKey ? GRID * 4 : GRID, dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0, dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
        commit(nudgeElements(designRef.current, [chosen.id], dx, dy), `nudge:${chosen.id}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const removePoint = (id: string, index: number) => {
    const wire = designRef.current.wires.find(item => item.id === id), ends = wire && wireEnds(designRef.current, wire);
    if (!wire || !ends) return;
    commit(setWirePoints(designRef.current, id, removeCablePoint(ends.from, ends.to, wire.points, index)));
    setActivePoint(null);
  };
  const removePointOrSelected = () => {
    const chosen = selectionRef.current, point = activePointRef.current;
    if (chosen?.kind === "wire" && point?.wire === chosen.id) removePoint(point.wire, point.index); else removeSelected();
  };
  const removeSelected = () => {
    const chosen = selectionRef.current;
    if (!chosen) return;
    if (chosen.kind === "element") commit(removeElement(designRef.current, chosen.id));
    else if (chosen.kind === "wire") commit(removeWire(designRef.current, chosen.id));
    else commit(removeFrame(designRef.current, chosen.id));
    setSelection(null);
  };

  // ---- files ----
  const download = (name: string, type: string, content: string) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    link.href = url; link.download = name; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const exportJson = () => { download("alarm-design.json", "application/json", JSON.stringify(buildAlarmDoc(designRef.current), null, 2)); say(t("elExported")); };
  const exportSvg = () => {
    const box = designBounds(designRef.current), svgNode = svgRef.current;
    if (!box || !svgNode) return;
    const clone = svgNode.cloneNode(true) as SVGSVGElement;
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
    download("alarm-design.svg", "image/svg+xml", new XMLSerializer().serializeToString(clone));
    say(t("elExported"));
  };
  const importJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = parseAlarmDoc(JSON.parse(await file.text()));
      if (!parsed) throw new Error("not a design");
      commit(parsed); setSelection(null); fitted.current = false; window.setTimeout(fit, 0); say(t("elImported"));
    } catch { say(t("elImportBad")); }
    if (fileInput.current) fileInput.current.value = "";
  };
  const startNew = async (example: boolean) => {
    if (designRef.current.elements.length && !(await askConfirm(t("elClearConfirm"), t))) return;
    commit(example ? housePreset(t) : emptyDesign()); setSelection(null); setWireFrom(null);
    window.setTimeout(fit, 0);
  };
  const applyTemplate = async (id: string) => {
    const template = TEMPLATES.find(item => item.id === id);
    const made = template && designFromTemplate(template, t);
    if (!template || !made) return;
    if (designRef.current.elements.length && !(await askConfirm(t("elClearConfirm"), t))) return;
    commit(made); setSelection(null); setWireFrom(null);
    window.setTimeout(fit, 0);
    say(t("tpl_applied").replace("{0}", t(template.titleKey)));
  };
  const drawWhatWasFound = () => {
    if (nodes.length === 0) return;
    const result = drawPanels(designRef.current, nodes);
    if (result.added === 0) { say(t("ad_nothing_new")); return; }
    commit(result.design);
    say(format(t("ad_drawn_found"), [result.added]));
    window.setTimeout(fit, 0);
  };

  // Tying an element to a panel (and a sensor to one of its zones); a sensor takes its zone's name and kind when it has none yet.
  const bindPanel = (element: Element, node: string | undefined, zone?: string) => {
    let next = setBinding(designRef.current, element.id, node, zone);
    const reading = node && zone ? nodeById.get(node)?.state.zones.find(item => item.id === zone) : undefined;
    if (reading) {
      if (!element.name) next = renameElement(next, element.id, reading.name || reading.id);
      next = setProp(next, element.id, "zone_kind", reading.kind);
    }
    if (node && !zone && kindDef(element.kind)?.category === "central") next = setProp(next, element.id, "node_id", node);
    commit(next);
  };

  // ---- the state of the panel or zone an element is tied to ----
  const liveOf = (element: Element): "on" | "off" | "missing" | "alarm" | undefined => {
    const bind = element.bind;
    if (!bind?.node) return undefined;
    const node = nodeById.get(bind.node);
    if (!node) return "missing";
    if (node.stale) return "off";
    if (bind.zone) {
      const zone = node.state.zones.find(item => item.id === bind.zone);
      if (!zone) return "missing";
      return zone.state !== "normal" && !zone.bypassed ? "alarm" : "on";
    }
    return node.state.phase === "alarm" || node.state.siren ? "alarm" : "on";
  };
  const selectedElement = selection?.kind === "element" ? design.elements.find(element => element.id === selection.id) : undefined;
  const selectedWire = selection?.kind === "wire" ? design.wires.find(wire => wire.id === selection.id) : undefined;
  const selectedFrame = selection?.kind === "frame" ? design.frames.find(frame => frame.id === selection.id) : undefined;
  const pointerTarget = wireFrom ? designRef.current.elements.find(element => element.id === wireFrom.element) : undefined;
  const wireStart = pointerTarget ? portPosition(pointerTarget, wireFrom!.port) : undefined;
  const wireEndPort = wireFrom && hoverPort ? canConnect(design, wireFrom, hoverPort) : undefined;
  const chosenMedium = wireFrom && pointerTarget ? portOf(pointerTarget, wireFrom.port)?.medium : undefined;

  // ---- drawing ----
  const wireMedium = (wire: Wire) => { const element = design.elements.find(item => item.id === wire.from.element); return (element && portOf(element, wire.from.port)?.medium) ?? "loop"; };
  const renderWire = (wire: Wire): ReactNode => {
    const medium = wireMedium(wire), colour = MEDIUM_COLOUR[medium], chosen = selection?.kind === "wire" && selection.id === wire.id;
    const text = [wire.label, wire.length_m !== undefined ? `${wire.length_m} m` : ""].filter(Boolean).join(" · ");
    const endName = (id: string) => { const element = design.elements.find(item => item.id === id); return element ? element.name || label(element.kind) : "?"; };
    return <CableLine key={wire.id} label={`${t("sold_wire")}: ${endName(wire.from.element)} → ${endName(wire.to.element)}`} testId={`alarm-${wire.id}`} route={wirePath(design, wire)} colour={colour} chosen={chosen} text={text} width={medium === "loop" || medium === "power" ? 2.6 : 1.8} dash={medium === "radio" ? "3 5" : medium === "bus" ? "10 4" : undefined}
      onPick={() => { setSelection({ kind: "wire", id: wire.id }); setActivePoint(null); setPanel("properties"); }} />;
  };
  const renderHandles = (): ReactNode => {
    const wire = selectedWire, ends = wire && wireEnds(design, wire);
    if (!wire || !ends) return null;
    return <CableHandles testId={`wire-handle-${wire.id}`} handles={cableHandles(ends.from, ends.to, wire.points)} colour={MEDIUM_COLOUR[wireMedium(wire)]} titles={{ point: t("sold_point_move"), add: t("sold_point_add") }}
      onGrab={(event, handle) => {
        setActivePoint(handle.kind === "point" ? { wire: wire.id, index: handle.index } : null);
        drag.current = { type: "cable", id: wire.id, start: toWorld(event), origin: { x: handle.x, y: handle.y }, before: designRef.current, moved: false, handle, ends };
      }}
      onNudge={(handle, dx, dy) => {
        commit(setWirePoints(designRef.current, wire.id, dragCable(ends.from, ends.to, wire.points, handle, { x: handle.x + dx, y: handle.y + dy })), `cable:${wire.id}:${handle.index}`);
        setActivePoint({ wire: wire.id, index: handle.index });
      }}
      onRemove={index => removePoint(wire.id, index)} />;
  };
  const connected = new Set<string>();
  for (const wire of design.wires) { connected.add(`${wire.from.element}/${wire.from.port}`); connected.add(`${wire.to.element}/${wire.to.port}`); }

  const renderElement = (element: Element): ReactNode => {
    const def = kindDef(element.kind);
    if (!def) return null;
    const { w: boxW, h: boxH } = sizeOf(element);
    const chosen = selection?.kind === "element" && selection.id === element.id;
    const fullName = element.name || label(element.kind), name = fullName.length > 17 ? `${fullName.slice(0, 16)}…` : fullName, summary = summaryOf(element);
    return <g key={element.id} transform={`translate(${element.x} ${element.y})`} style={{ cursor: "grab" }} onPointerDown={event => onElementDown(event, element)}
      tabIndex={0} role="button" aria-label={element.name || label(element.kind)} aria-current={selection?.kind === "element" && selection.id === element.id ? true : undefined}
      onKeyDown={event => { if (event.key !== "Enter" && event.key !== " ") return; event.preventDefault(); event.stopPropagation(); setSelection({ kind: "element", id: element.id }); setPanel("properties"); }}>
      <ElementBody kind={element.kind} selected={chosen} tone={toneOf.get(element.id)} live={liveOf(element)} rot={rotationOf(element)} />
      <text x={boxW / 2} y={boxH + 13} textAnchor="middle" fontSize={11} fontWeight={700} fill="#e2eef2" fontFamily='"Space Grotesk", "Segoe UI", system-ui, sans-serif' stroke="#060d13" strokeWidth={3} paintOrder="stroke">{name}<title>{fullName}</title></text>
      {chosen && <g data-editor="rotate" style={{ cursor: "pointer" }} onPointerDown={event => { event.stopPropagation(); commit(rotateElement(designRef.current, element.id)); }}><circle cx={boxW / 2} cy={-14} r={10} fill="#0b2530" stroke="#00e5ff" strokeWidth={1.5} /><text x={boxW / 2} y={-9.5} textAnchor="middle" fontSize={13} fill="#00e5ff">↻<title>{t("ad_rotate")}</title></text></g>}
      {summary && <text x={boxW / 2} y={boxH + 25} textAnchor="middle" fontSize={9.5} fill="#8fb3bc" fontFamily='"DM Mono", ui-monospace, Consolas, monospace' stroke="#060d13" strokeWidth={3} paintOrder="stroke">{summary}</text>}
    </g>;
  };
  const renderPorts = (element: Element): ReactNode => {
    if (!kindDef(element.kind)) return null;
    return portsOf(element).map((port: PortDef) => {
      const at = portPosition(element, port.id)!, ref: PortRef = { element: element.id, port: port.id }, key = `${element.id}/${port.id}`;
      const isHover = hoverPort?.element === element.id && hoverPort.port === port.id, isStart = wireFrom?.element === element.id && wireFrom.port === port.id;
      const candidate = wireFrom && !isStart ? canConnect(design, wireFrom, ref) === undefined : false;
      const mediumOk = !chosenMedium || port.medium === chosenMedium;
      const r = isHover || isStart ? 7 : candidate ? 6 : 4.5;
      return <g key={key} data-editor="port" onPointerDown={event => onPortDown(event, ref)} onPointerUp={event => onPortUp(event, ref)} onPointerEnter={() => setHoverPort(ref)} onPointerLeave={() => setHoverPort(current => current && current.element === ref.element && current.port === ref.port ? null : current)} style={{ cursor: "crosshair" }} opacity={wireFrom && !mediumOk ? 0.25 : 1}>
        <circle cx={at.x} cy={at.y} r={12} fill="transparent" />
        <circle cx={at.x} cy={at.y} r={r} fill={connected.has(key) || isStart ? MEDIUM_COLOUR[port.medium] : "#060d13"} stroke={candidate ? "#ffffff" : MEDIUM_COLOUR[port.medium]} strokeWidth={candidate ? 2 : 1.6} />
        {isHover && <title>{port.id}</title>}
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
  const choiceText = (value: string) => { const key = `adv_${value.replace(/[^A-Za-z0-9]+/g, "_")}`, text = t(key); return text === key ? value : text; };
  const propField = (element: Element, prop: PropDef): ReactNode => {
    const value = element.props[prop.key];
    const title = t(`adp_${prop.key}`);
    if (prop.type === "number") return <label key={prop.key}>{title}<NumberDraft key={`${element.id}:${prop.key}`} min={prop.min} max={prop.max} step={prop.step ?? 1} value={typeof value === "number" ? value : 0} onCommit={next => commit(setProp(designRef.current, element.id, prop.key, next), `prop:${element.id}:${prop.key}`)} /></label>;
    if (prop.type === "choice") return <label key={prop.key}>{title}<select value={String(value)} onChange={event => commit(setProp(designRef.current, element.id, prop.key, event.target.value))}>{prop.choices.map(choice => <option key={choice} value={choice}>{choiceText(choice)}</option>)}</select></label>;
    return <label key={prop.key}>{title}<input type="text" autoComplete="off" maxLength={prop.max} value={String(value ?? "")} onChange={event => commit(setProp(designRef.current, element.id, prop.key, prop.key === "node_id" ? event.target.value.trim() : event.target.value), `prop:${element.id}:${prop.key}`)} /></label>;
  };
  const elementPanel = (element: Element): ReactNode => {
    const def = kindDef(element.kind)!;
    const isCentral = def.kind === "central", isSensor = def.category === "sensor";
    const bound = element.bind?.node ? nodeById.get(element.bind.node) : undefined;
    const zones = bound?.state.zones ?? [];
    const takenZones = new Set(design.elements.filter(other => other.id !== element.id && other.bind?.node === element.bind?.node).map(other => other.bind?.zone).filter(Boolean));
    const takenNodes = new Set(design.elements.filter(other => other.id !== element.id && other.kind === "central" && !other.bind?.zone).map(other => other.bind?.node).filter(Boolean));
    const reading = element.bind?.zone ? zones.find(zone => zone.id === element.bind?.zone) : undefined;
    return <div className="ed-form">
      <h4><span style={{ color: CATEGORY_COLOUR[def.category] }}>●</span> {label(element.kind)}</h4>
      <label>{t("elName")}<input type="text" maxLength={60} value={element.name} placeholder={label(element.kind)} onChange={event => commit(renameElement(designRef.current, element.id, event.target.value), `name:${element.id}`)} /></label>
      <label>{t("ad_replace")}<select value="" onChange={event => { if (event.target.value) commit(replaceKind(designRef.current, element.id, event.target.value)); }}><option value="">{t("ad_replace_pick")}</option>{KINDS.filter(other => other.kind !== element.kind && other.category === def.category).map(other => <option key={other.kind} value={other.kind}>{label(other.kind)}</option>)}</select></label>
      <button onClick={() => commit(rotateElement(designRef.current, element.id))}>↻ {t("ad_rotate")}</button>
      {def.props.map(prop => propField(element, prop))}
      {isCentral && <label>{t("ad_bind_panel")}<select value={element.bind?.node ?? ""} onChange={event => bindPanel(element, event.target.value || undefined)}>
        <option value="">{t("elBindNone")}</option>
        {element.bind?.node && !nodeById.has(element.bind.node) && <option value={element.bind.node}>{element.bind.node}</option>}
        {nodes.filter(node => !takenNodes.has(node.node_id)).map(node => <option key={node.node_id} value={node.node_id}>{node.node_id}</option>)}
      </select></label>}
      {isSensor && <>
        <label>{t("ad_bind_central")}<select value={element.bind?.node ?? ""} onChange={event => bindPanel(element, event.target.value || undefined)}>
          <option value="">{t("elBindNone")}</option>
          {element.bind?.node && !nodeById.has(element.bind.node) && <option value={element.bind.node}>{element.bind.node}</option>}
          {nodes.map(node => <option key={node.node_id} value={node.node_id}>{node.node_id}</option>)}
        </select></label>
        {element.bind?.node && <label>{t("ad_bind_zone")}<select value={element.bind.zone ?? ""} onChange={event => bindPanel(element, element.bind?.node, event.target.value || undefined)}>
          <option value="">{t("elBindNone")}</option>
          {element.bind.zone && !zones.some(zone => zone.id === element.bind?.zone) && <option value={element.bind.zone}>{element.bind.zone}</option>}
          {zones.filter(zone => !takenZones.has(zone.id)).map(zone => <option key={zone.id} value={zone.id}>{zone.name || zone.id}</option>)}
        </select></label>}
      </>}
      {bound && !element.bind?.zone && <p className="ed-note">{bound.stale ? t("ad_panel_stale") : `${t(`ad_phase_${bound.state.phase}`)} · ${bound.state.mode === "disarmed" ? t("ad_mode_disarmed") : bound.state.mode === "away" ? t("ad_mode_away") : t("ad_mode_stay")}${bound.state.siren ? ` · ${t("ad_siren_on")}` : ""}`}</p>}
      {reading && <p className="ed-note">{`${t(`ad_zone_${reading.state}`)}${reading.bypassed ? ` · ${t("ad_bypassed")}` : ""}`}</p>}
      {element.bind?.node && !bound && panels && <p className="ed-note">{t("ad_bound_missing")}</p>}
      {element.bind?.node && openPanels && <button onClick={openPanels}>{t("ad_open_panels")}</button>}
      <div className="ed-actions"><button onClick={() => { const copy = duplicateElement(designRef.current, element.id); if (copy) { commit(copy.design); setSelection({ kind: "element", id: copy.id }); } }}>{t("elDuplicate")}</button><button className="danger" onClick={removeSelected}>{t("elDelete")}</button></div>
    </div>;
  };
  const wirePanel = (wire: Wire): ReactNode => {
    const from = design.elements.find(element => element.id === wire.from.element), to = design.elements.find(element => element.id === wire.to.element);
    return <div className="ed-form">
      <h4><span style={{ color: MEDIUM_COLOUR[wireMedium(wire)] }}>●</span> {t(`ad_medium_${wireMedium(wire)}`)}</h4>
      <p className="ed-note">{from ? from.name || label(from.kind) : "?"} → {to ? to.name || label(to.kind) : "?"}</p>
      <label>{t("elWireLength")}<input type="number" min={0} max={5000} step={0.5} value={wire.length_m ?? ""} placeholder="—" onChange={event => commit(updateWire(designRef.current, wire.id, { length_m: event.target.value === "" ? null : Number(event.target.value) }), `len:${wire.id}`)} /></label>
      <label>{t("elWireLabel")}<input type="text" maxLength={40} value={wire.label ?? ""} onChange={event => commit(updateWire(designRef.current, wire.id, { label: event.target.value }), `lab:${wire.id}`)} /></label>
      <CableNotes t={t} points={wire.points?.length ?? 0} />
      <div className="ed-actions">
        <button type="button" data-action="auto-route" disabled={!wire.points} onClick={() => { commit(setWirePoints(designRef.current, wire.id, undefined)); setActivePoint(null); }}>{t("sold_auto_route")}</button>
        <button className="danger" onClick={removeSelected}>{t("elDelete")}</button>
      </div>
    </div>;
  };
  const framePanel = (frame: Frame): ReactNode => <div className="ed-form">
    <h4>{t("elFrame")}</h4>
    <label>{t("elName")}<input type="text" maxLength={60} value={frame.name} onChange={event => commit(updateFrame(designRef.current, frame.id, { name: event.target.value }), `frame:${frame.id}`)} /></label>
    <div className="ed-swatches" role="radiogroup" aria-label={t("elFrameColour")}>{(Object.keys(FRAME_COLOURS) as FrameColour[]).map(colour => <button key={colour} role="radio" aria-checked={frame.colour === colour} className={frame.colour === colour ? "on" : ""} style={{ background: FRAME_COLOURS[colour] }} onClick={() => commit(updateFrame(designRef.current, frame.id, { colour }))} title={colour} />)}</div>
    <div className="ed-actions"><button className="danger" onClick={removeSelected}>{t("elDelete")}</button></div>
  </div>;
  const totalsPanel = (): ReactNode => {
    const totals = analysis.totals;
    return <div className="ed-totals">
      <h4>{t("elTotals")}</h4>
      <dl>
        <dt>{t("elDrawn")}</dt><dd>{totals.elements}</dd><dt>{t("ad_centrals")}</dt><dd>{totals.centrals}</dd>
        <dt>{t("ad_sensors")}</dt><dd>{totals.sensors}</dd><dt>{t("ad_outputs")}</dt><dd>{totals.outputs}</dd><dt>{t("ad_controls")}</dt><dd>{totals.controls}</dd>
        <dt>{t("ad_links")}</dt><dd>{totals.links}</dd><dt>{t("ad_wired")}</dt><dd>{totals.wired}</dd><dt>{t("ad_wireless")}</dt><dd>{totals.wireless}</dd>
        <dt>{t("ad_tied")}</dt><dd>{totals.bound}</dd>
      </dl>
      <p className="ed-note">{t("ad_disclaimer")}</p>
    </div>;
  };
  const issueText = (issue: Issue): string => format(t(`adi_${issue.code}`), issue.args);
  const focusIssue = (issue: Issue) => {
    if (issue.element) setSelection({ kind: "element", id: issue.element });
    else if (issue.wire) setSelection({ kind: "wire", id: issue.wire });
    setPanel("properties");
  };

  const paletteItem = (kind: string): ReactNode => <button key={kind} aria-pressed={place === kind} className={`ed-item ${place === kind ? "on" : ""}`} draggable onDragStart={event => { event.dataTransfer.setData("text/armor-kind", kind); event.dataTransfer.effectAllowed = "copy"; }}
    onClick={() => { setPlace(current => current === kind ? null : kind); setTool("select"); setWireFrom(null); say(t("elPlaceHint")); }} title={label(kind)}><KindSwatch kind={kind} size={30} /><span>{label(kind)}</span></button>;

  return <section className="electrical-designer network-designer alarm-designer">
    <header className="ed-head" data-tour="ad-head">
      <MenuTitle kind="drawAlarm"><p className="eyebrow">{t("alarmDesigner")}</p><h2>{t("ad_title")}</h2><p className="muted">{t("ad_help")}</p></MenuTitle>
      <span className={`ed-status ${status}`}>{status === "saved" ? t("elSaved") : status === "saving" ? t("elSaving") : status === "offline" ? t("elOffline") : ""}</span>
    </header>
    <div className="ed-layout">
      <aside data-tour="ad-palette" className="ed-palette" aria-label={t("elPalette")}>
        <h3>{t("elPalette")}</h3>
        {CATEGORY_ORDER.map(category => <details key={category} open>
          <summary style={{ borderColor: CATEGORY_COLOUR[category] }}><span style={{ background: CATEGORY_COLOUR[category] }} />{t(`adc_${category}`)}</summary>
          <div className="ed-items">{kindsIn(category).map(def => paletteItem(def.kind))}</div>
        </details>)}
      </aside>
      <div className="ed-main">
        <div className="ed-toolbar" role="toolbar" data-tour="ad-toolbar">
          <div className="ed-group" role="group" aria-label={t("ad_group_edit")}>
            <button aria-pressed={tool === "select" && !place} className={tool === "select" && !place ? "on" : ""} onClick={() => { setTool("select"); setPlace(null); setWireFrom(null); }} title={`${t("elToolSelect")} (V)`} aria-label={t("elToolSelect")}>↖</button>
            <button aria-pressed={tool === "wire"} className={tool === "wire" ? "on" : ""} onClick={() => { setTool("wire"); setPlace(null); say(t("elWiringHint")); }} title={`${t("ad_tool_link")} (W)`} aria-label={t("ad_tool_link")}>⌁</button>
            <button onClick={() => { const added = addFrame(designRef.current, snap((-view.x + 80) / view.k), snap((-view.y + 80) / view.k)); if (added) { commit(added.design); setSelection({ kind: "frame", id: added.id }); } }} title={t("elToolFrame")} aria-label={t("elToolFrame")}>▭</button>
            <button onClick={undo} disabled={!past.current.length} title={`${t("elUndo")} (Ctrl+Z)`} aria-label={t("elUndo")}>↶</button>
            <button onClick={redo} disabled={!future.current.length} title={`${t("elRedo")} (Ctrl+Y)`} aria-label={t("elRedo")}>↷</button>
            <button onClick={fit} title={t("elFit")} aria-label={t("elFit")}>⤢</button>
          </div>
          <div className="ed-group" role="group" aria-label={t("ad_group_design")}>
            <button onClick={() => startNew(false)} title={t("elNew")} aria-label={t("elNew")}>▢</button>
            <button onClick={() => startNew(true)} title={t("ad_example")} aria-label={t("ad_example")}>⌂</button>
            {aids && <select className="ed-templates" value="" onChange={event => { void applyTemplate(event.target.value); }} title={t("tpl_help")} aria-label={t("tpl_button")}>
              <option value="">{t("tpl_pick")}</option>
              {TEMPLATES.map(template => <option key={template.id} value={template.id} title={t(template.descriptionKey)}>{t(template.titleKey)}</option>)}
            </select>}
            <button className="ed-found" onClick={drawWhatWasFound} disabled={nodes.length === 0} title={t("ad_draw_found")} aria-label={t("ad_draw_found")}>⌕</button>
            {openVersions && <button onClick={openVersions} title={t("versionsTitle")} aria-label={t("versionsTitle")}>⟲</button>}
          </div>
          <div className="ed-group" role="group" aria-label={t("ad_group_files")}>
            <button onClick={exportJson} title={t("elExportJson")} aria-label={t("elExportJson")}>{"{ }"}</button>
            <button onClick={exportSvg} disabled={!design.elements.length && !design.frames.length} title={t("elExportSvg")} aria-label={t("elExportSvg")}>◫</button>
            <button onClick={() => fileInput.current?.click()} title={t("elImport")} aria-label={t("elImport")}>⇪</button>
            <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={event => void importJson(event.target.files?.[0])} />
          </div>
          <span className="grow" />
          <button className={`ed-badge ${errors ? "bad" : warnings ? "warn" : "ok"}`} onClick={() => setPanel("checks")}>{errors} {t("elIssueErrors")} · {warnings} {t("elIssueWarnings")}</button>
        </div>
        <div data-tour="ad-canvas" ref={canvas} className="ed-canvas" onDragOver={event => { if (event.dataTransfer.types.includes("text/armor-kind")) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; } }}
          onDrop={event => { const kind = event.dataTransfer.getData("text/armor-kind"); if (kind) { event.preventDefault(); placeAt(kind, toWorld(event), false); } }} onContextMenu={event => event.preventDefault()}>
          <svg ref={svgRef} width="100%" height="100%" className={`ed-svg ${place ? "placing" : ""} ${tool === "wire" || wireFrom ? "wiring" : ""}`} onPointerDown={onBackgroundDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <defs>
              <pattern id="ad-grid-small" width={GRID * view.k} height={GRID * view.k} patternUnits="userSpaceOnUse" x={view.x} y={view.y}><path d={`M ${GRID * view.k} 0 L 0 0 0 ${GRID * view.k}`} fill="none" stroke="#0f2f3a" strokeWidth={1} /></pattern>
              <pattern id="ad-grid-big" width={GRID * 5 * view.k} height={GRID * 5 * view.k} patternUnits="userSpaceOnUse" x={view.x} y={view.y}><path d={`M ${GRID * 5 * view.k} 0 L 0 0 0 ${GRID * 5 * view.k}`} fill="none" stroke="#17505f" strokeWidth={1.2} /></pattern>
            </defs>
            <rect data-editor="grid" width="100%" height="100%" fill="#060d13" />
            <rect data-editor="grid" width="100%" height="100%" fill="url(#ad-grid-small)" />
            <rect data-editor="grid" width="100%" height="100%" fill="url(#ad-grid-big)" />
            <g data-world="" transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
              {design.frames.map(renderFrame)}
              {design.wires.map(renderWire)}
              {design.elements.map(renderElement)}
              <g data-editor="ports">{design.elements.map(renderPorts)}</g>
              {renderHandles()}
              {wireFrom && wireStart && pointer && <line data-editor="draft" x1={wireStart.x} y1={wireStart.y} x2={pointer.x} y2={pointer.y} stroke={chosenMedium ? MEDIUM_COLOUR[chosenMedium] : "#fff"} strokeWidth={2} strokeDasharray="6 4" pointerEvents="none" />}
              {place && pointer && (() => { const def = kindDef(place)!; return <rect data-editor="ghost" x={snap(pointer.x - def.w / 2)} y={snap(pointer.y - def.h / 2)} width={def.w} height={def.h} rx={8} fill={CATEGORY_COLOUR[def.category]} fillOpacity={0.18} stroke={CATEGORY_COLOUR[def.category]} strokeDasharray="5 4" pointerEvents="none" />; })()}
            </g>
          </svg>
          {(notice || wireEndPort) && <p className="ed-notice" role="status">{wireEndPort ? t(`aderr_${wireEndPort as ConnectError}`) : notice}</p>}
          {!design.elements.length && !design.frames.length && <div className="ed-empty"><p>{t("elPlaceHint")}</p><button onClick={() => startNew(true)}>{t("ad_example")}</button></div>}
          <p className="ed-keys">{t("elKeys")}</p>
        </div>
      </div>
      <aside className="ed-side" data-tour="ad-side">
        <div className="ed-tabs" role="tablist">
          <button role="tab" aria-selected={panel === "properties"} className={panel === "properties" ? "on" : ""} onClick={() => setPanel("properties")}>{t("elInspector")}</button>
          <button role="tab" aria-selected={panel === "checks"} className={panel === "checks" ? "on" : ""} onClick={() => setPanel("checks")}>{t("elChecks")} <b className={errors ? "bad" : warnings ? "warn" : ""}>{analysis.issues.length}</b></button>
          {modesPanel && <button role="tab" aria-selected={panel === "modes"} className={panel === "modes" ? "on" : ""} data-testid="ad-tab-modes" data-tour="ad-modes" onClick={() => setPanel("modes")}>{t("am_ed_tab")}</button>}
        </div>
        {panel === "modes" && modesPanel ? modesPanel : panel === "properties" ? (selectedElement ? elementPanel(selectedElement) : selectedWire ? wirePanel(selectedWire) : selectedFrame ? framePanel(selectedFrame) : totalsPanel())
          : <div className="ed-issues">{analysis.issues.length === 0 ? <p className="ed-note">{t("elNoIssues")}</p> : analysis.issues.map((issue, index) => <button key={`${issue.code}-${index}`} className={`ed-issue ${issue.level}`} onClick={() => focusIssue(issue)}><i />{issueText(issue)}</button>)}<p className="ed-note">{t("ad_disclaimer")}</p></div>}
      </aside>
    </div>
  </section>;
}

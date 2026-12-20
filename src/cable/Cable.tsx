/**
 * How a cable of a designer is drawn: the line (with a wide invisible one over it that picks it) and, for the chosen one, its handles. The two are separate pieces so that a designer puts
 * the handles above everything else in the drawing, where the pointer can reach them. A designer starts a drag from `onGrab` and takes the pointer only once it moves, so that a double
 * click still removes a point.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { CABLE_STEP, cableMiddle, cablePath, type CableHandle, type CablePoint } from "./geometry";

/** What an arrow key does to a handle, in steps of the grid (four with Shift). */
const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** The key was for the focused part of the drawing: the shortcuts of the page must not answer it too. */
const keep = (event: ReactKeyboardEvent) => { event.preventDefault(); event.stopPropagation(); };

type LineProps = { route: readonly CablePoint[]; colour: string; width?: number; dash?: string; chosen: boolean; text?: string; testId?: string; label?: string; onPick: () => void };

export function CableLine({ route, colour, width = 2.4, dash, chosen, text, testId, label, onPick }: LineProps) {
  if (route.length < 2) return null;
  const path = cablePath(route), middle = cableMiddle(route);
  return <g data-testid={testId}>
    <path d={path} fill="none" stroke={colour} strokeWidth={chosen ? width + 1.4 : width} strokeDasharray={dash} strokeLinejoin="round" strokeLinecap="round" opacity={chosen ? 1 : 0.9} />
    {chosen && <path d={path} fill="none" stroke={colour} strokeWidth={9} opacity={0.18} strokeLinejoin="round" />}
    <path data-editor="pick" d={path} fill="none" stroke="transparent" strokeWidth={14} style={{ cursor: "pointer" }} tabIndex={0} role="button" aria-label={label ?? text} aria-current={chosen || undefined}
      onPointerDown={event => { if (event.button !== 0) return; event.stopPropagation(); onPick(); }} onKeyDown={event => { if (event.key !== "Enter" && event.key !== " ") return; keep(event); onPick(); }} />
    {text && <text x={middle.x} y={middle.y - 5} textAnchor="middle" fontSize={9} fill={colour} fontFamily='"DM Mono", ui-monospace, Consolas, monospace' stroke="#060d13" strokeWidth={3} paintOrder="stroke">{text}</text>}
  </g>;
}

type HandlesProps = { handles: readonly CableHandle[]; colour: string; testId: string; titles: { point: string; add: string }; onGrab: (event: ReactPointerEvent, handle: CableHandle) => void; onRemove: (index: number) => void; onNudge?: (handle: CableHandle, dx: number, dy: number) => void };

export function CableHandles({ handles, colour, testId, titles, onGrab, onRemove, onNudge }: HandlesProps) {
  const group = useRef<SVGGElement>(null), wanted = useRef<number | null>(null);
  // a point made with the keyboard takes the focus, so that the arrows go on moving it
  useEffect(() => {
    if (wanted.current === null) return;
    group.current?.querySelector<SVGGElement>(`[data-point="${wanted.current}"]`)?.focus();
    wanted.current = null;
  });
  const onKey = (event: ReactKeyboardEvent, handle: CableHandle) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Delete" || event.key === "Backspace") { keep(event); if (handle.kind === "point") onRemove(handle.index); return; }
    const arrow = ARROWS[event.key], add = handle.kind === "add" && (event.key === "Enter" || event.key === " ");
    if (!onNudge || (!arrow && !add)) return;
    keep(event);
    const distance = CABLE_STEP * (event.shiftKey ? 4 : 1);
    if (handle.kind === "add") wanted.current = handle.index;
    onNudge(handle, (arrow?.[0] ?? 0) * distance, (arrow?.[1] ?? 0) * distance);
  };
  return <g data-editor="handle" ref={group}>
    {handles.map(handle => <g key={`${handle.kind}-${handle.index}`} data-testid={`${testId}-${handle.kind}-${handle.index}`} data-point={handle.kind === "point" ? handle.index : undefined} style={{ cursor: handle.kind === "point" ? "move" : "copy" }}
      tabIndex={0} role="button" aria-label={`${handle.kind === "point" ? titles.point : titles.add} (${handle.index + 1})`} onKeyDown={event => onKey(event, handle)}
      onPointerDown={event => { if (event.button !== 0) return; event.stopPropagation(); onGrab(event, handle); }}
      onDoubleClick={event => { event.stopPropagation(); if (handle.kind === "point") onRemove(handle.index); }}>
      <title>{handle.kind === "point" ? titles.point : titles.add}</title>
      <circle cx={handle.x} cy={handle.y} r={handle.kind === "point" ? 11 : 8} fill="transparent" />
      {handle.kind === "point"
        ? <circle cx={handle.x} cy={handle.y} r={6} fill="#060d13" stroke={colour} strokeWidth={2.4} />
        : <rect x={handle.x - 3.5} y={handle.y - 3.5} width={7} height={7} transform={`rotate(45 ${handle.x} ${handle.y})`} fill={colour} fillOpacity={0.75} />}
    </g>)}
  </g>;
}

/** What the properties of a chosen cable say about its route. */
export function CableNotes({ t, points }: { t: (key: string) => string; points: number }) {
  return <>
    <p className="ed-note">{t("sold_points").replace("{0}", String(points))}</p>
    <p className="ed-note">{t("sold_cable_hint")}</p>
  </>;
}

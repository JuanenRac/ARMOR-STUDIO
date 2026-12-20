/**
 * Solar Designer symbols: a small drawing for every kind of element, in the colour of its group. Simplified pictures, not the exact ones of a standard.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { ReactNode } from "react";
import { CATEGORY_COLOUR, kindDef } from "./model";

const stroke = (colour: string, width = 2) => ({ fill: "none", stroke: colour, strokeWidth: width, strokeLinecap: "round" as const, strokeLinejoin: "round" as const });
const word = (colour: string, text: string, y = 24, size = 11) => <text x={20} y={y} textAnchor="middle" fontSize={size} fontWeight={700} fill={colour} fontFamily='"DM Mono", ui-monospace, Consolas, monospace'>{text}</text>;

/** The picture inside a 40 by 40 box. */
function glyph(kind: string, colour: string): ReactNode {
  const s = stroke(colour);
  switch (kind) {
    case "pv-array": return <g {...s}><path d="M5 31 L12 11 H35 L28 31 Z M8.5 21 H31.5 M19 11 L15 31 M27 11 L23 31" /><circle cx="33" cy="6" r="3" /></g>;
    case "grid": return <g {...s}><path d="M20 4 L11 36 M20 4 L29 36 M14 25 H26 M16 15 H24 M8 11 H32" /></g>;
    case "generator": return <g {...s}><circle cx="20" cy="20" r="14" />{word(colour, "G", 25, 14)}</g>;
    case "inverter-hybrid": return <g>{word(colour, "DC⇄AC", 18, 10)}<path {...s} d="M8 28 q6 -8 12 0 t12 0" /></g>;
    case "inverter-offgrid": return <g>{word(colour, "DC→AC", 18, 10)}<path {...s} d="M8 28 q6 -8 12 0 t12 0" /></g>;
    case "inverter-grid": return <g>{word(colour, "GRID", 17, 10)}<path {...s} d="M8 28 q6 -8 12 0 t12 0" /></g>;
    case "mppt": return <g>{word(colour, "MPPT", 22, 12)}<path {...s} d="M4 33 L10 29 L16 31 L22 27 L30 29 L36 23" /></g>;
    case "battery-rack": return <g {...s}><rect x="6" y="6" width="28" height="8" rx="2" /><rect x="6" y="16" width="28" height="8" rx="2" /><rect x="6" y="26" width="28" height="8" rx="2" /><path d="M10 10 H14 M10 20 H14 M10 30 H14" /></g>;
    case "battery-bms": return <g {...s}><rect x="4" y="12" width="28" height="16" rx="2" /><path d="M32 17 H36 V23 H32 M10 16 V24 M16 16 V24 M22 16 V24" />{word(colour, "BMS", 38, 9)}</g>;
    case "battery-lead": return <g {...s}><rect x="6" y="12" width="28" height="22" rx="2" /><path d="M10 12 V7 H16 V12 M24 12 V7 H30 V12 M11 21 H17 M23 21 H29 M26 18 V24" /></g>;
    case "solar-node": return <g {...s}><rect x="8" y="10" width="24" height="20" rx="3" /><path d="M13 30 V35 M20 30 V35 M27 30 V35 M8 20 H3" /><circle cx="20" cy="20" r="3" fill={colour} /></g>;
    case "solar-screen": return <g {...s}><rect x="4" y="8" width="32" height="22" rx="3" /><path d="M16 34 H24 M20 30 V34 M9 24 L15 18 L20 22 L31 13" /></g>;
    case "panel-third": return <g {...s}><rect x="4" y="8" width="32" height="22" rx="3" /><path d="M16 34 H24 M20 30 V34 M20 21.5 V27" /><circle cx="20" cy="19" r="2.5" /></g>;
    case "server": return <g {...s}><rect x="8" y="6" width="24" height="12" rx="2" /><rect x="8" y="22" width="24" height="12" rx="2" /><path d="M13 12 H15 M13 28 H15 M22 12 H28 M22 28 H28" /></g>;
    case "pv-isolator": return <g {...s}><path d="M4 22 H13 M13 22 L28 12 M28 22 H36 M28 16 V28" /></g>;
    case "pv-combiner": return <g {...s}><rect x="12" y="8" width="16" height="24" rx="2" /><path d="M3 14 H12 M3 20 H12 M3 26 H12 M28 20 H37" /></g>;
    case "dc-fuse": return <g {...s}><rect x="9" y="14" width="22" height="12" rx="2" /><path d="M3 20 H37" /></g>;
    case "dc-breaker": case "ac-breaker": return <g {...s}><path d="M4 22 H13 M13 22 L27 11 M27 22 H36 M23 6 L31 14 M31 6 L23 14" /></g>;
    case "load-ac": return <g {...s}><path d="M3 20 H9 L12 11 L18 29 L24 11 L30 29 L33 20 H37" /></g>;
    case "load-dc": return <g>{word(colour, "DC", 14, 10)}<path {...s} d="M3 27 H9 L12 20 L18 34 L24 20 L30 34 L33 27 H37" /></g>;
    default: return null;
  }
}

/** The body of an element (its box and picture), drawn at the origin. */
export function SolarBody({ kind, selected, tone }: { kind: string; selected: boolean; tone?: "warn" | "bad" }) {
  const def = kindDef(kind);
  if (!def) return null;
  const colour = CATEGORY_COLOUR[def.category];
  const edge = tone === "bad" ? "#f87171" : tone === "warn" ? "#fbbf24" : colour;
  if (kind === "busbar-ac" || kind === "busbar-dc") return <g><rect width={def.w} height={def.h} fill="transparent" /><rect x={def.w / 2 - 5} y={0} width={10} height={def.h} rx={4} fill={colour} opacity={selected ? 1 : 0.85} stroke={selected ? "#00e5ff" : "none"} strokeWidth={2} /></g>;
  return <g>
    <rect width={def.w} height={def.h} rx={10} fill="#0a1a23" stroke={selected ? "#00e5ff" : edge} strokeWidth={selected ? 2.6 : 1.6} />
    <rect width={def.w} height={def.h} rx={10} fill={colour} fillOpacity={0.07} />
    <g transform={`translate(${def.w / 2 - 20} ${def.h / 2 - 20})`}>{glyph(kind, colour)}</g>
  </g>;
}

export function SolarSwatch({ kind, size = 30 }: { kind: string; size?: number }) {
  const def = kindDef(kind);
  if (!def) return null;
  const colour = CATEGORY_COLOUR[def.category];
  return <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">{kind === "busbar-ac" || kind === "busbar-dc" ? <rect x={16} y={4} width={8} height={32} rx={3} fill={colour} /> : glyph(kind, colour)}</svg>;
}

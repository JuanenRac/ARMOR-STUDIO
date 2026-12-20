/**
 * The animated logos of Studio: the A.R.M.O.R. shield of the sidebar and one small drawing per menu (a bell that swings, a lens that blinks, a radar that
 * sweeps, a rack whose lights run...). Plain SVG moved by CSS (anim.css); every movement stops under prefers-reduced-motion.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useId } from "react";
import "./anim.css";

export type LogoKind = "overview" | "weather" | "alarms" | "cameras" | "radar" | "devices" | "automations" | "record" | "history" | "network" | "system" | "services" | "hmi" | "configuration" | "electrical" | "alarmPanels" | "drawSite" | "drawAlarm" | "drawElectrical" | "drawNetwork" | "drawSolar";
const CYAN = "#00E5FF", AMBER = "#FFB020", GREEN = "#5DF0C4", RED = "#FF6F79";

/** The shield of the sidebar: a radar sweep turns inside it and a ring of light leaves it now and then. */
export function ArmorMark({ size = 40 }: { size?: number }) {
  const id = useId();
  return <svg className="am-mark" width={size} height={size} viewBox="-50 -50 100 100" role="img" aria-hidden="true">
    <defs>
      <clipPath id={`${id}-shield`}><path d="M0,-42 L33,-29 V2 C33,24 17,36 0,44 C-17,36 -33,24 -33,2 V-29 Z" /></clipPath>
      <radialGradient id={`${id}-sweep`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="scale(40)"><stop offset="0" stopColor={CYAN} stopOpacity=".7" /><stop offset="1" stopColor={CYAN} stopOpacity="0" /></radialGradient>
    </defs>
    <path className="am-ring" d="M0,-42 L33,-29 V2 C33,24 17,36 0,44 C-17,36 -33,24 -33,2 V-29 Z" fill="none" stroke={CYAN} strokeWidth="2" />
    <path d="M0,-42 L33,-29 V2 C33,24 17,36 0,44 C-17,36 -33,24 -33,2 V-29 Z" fill="#06202a" stroke={CYAN} strokeWidth="4" strokeLinejoin="round" className="am-shield" />
    <g clipPath={`url(#${id}-shield)`}>
      <circle r="23" fill="none" stroke={CYAN} strokeWidth="1.5" opacity=".5" /><circle r="13" fill="none" stroke={CYAN} strokeWidth="1.5" opacity=".5" />
      <g className="am-sweep"><path d="M0,0 L0,-40 A40,40 0 0 1 28,-28 Z" fill={`url(#${id}-sweep)`} /><path d="M0,0 L0,-40" stroke={CYAN} strokeWidth="2.4" strokeLinecap="round" /></g>
      <circle className="am-blip" cx="14" cy="-12" r="3" fill={AMBER} />
    </g>
    <circle r="3" fill={CYAN} />
  </svg>;
}

/** One small animated drawing per menu, 44 by 44 by default. */
export function MenuLogo({ kind, size = 44 }: { kind: LogoKind; size?: number }) {
  return <svg className={`ml ml-${kind}`} width={size} height={size} viewBox="0 0 64 64" role="img" aria-hidden="true" fill="none" stroke={CYAN} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    {DRAWINGS[kind]}
  </svg>;
}

const DRAWINGS: Record<LogoKind, React.ReactNode> = {
  overview: <>
    <path d="M32 6 L52 14 V32 C52 45 43 53 32 58 C21 53 12 45 12 32 V14 Z" className="ml-pulse" />
    <path d="M22 33 l7 7 l14 -16" stroke={GREEN} className="ml-draw" />
  </>,
  alarms: <>
    <circle className="ml-wave" cx="32" cy="34" r="14" stroke={RED} strokeWidth="2" />
    <circle className="ml-wave late" cx="32" cy="34" r="14" stroke={RED} strokeWidth="2" />
    <g className="ml-swing"><path d="M18 42 c4 -4 4 -8 4 -14 a10 10 0 0 1 20 0 c0 6 0 10 4 14 z" /><path d="M28 48 a4 4 0 0 0 8 0" /><path d="M32 14 v-4" /></g>
  </>,
  cameras: <>
    <rect x="6" y="18" width="40" height="28" rx="6" />
    <path d="M46 28 l12 -7 v22 l-12 -7" />
    <circle className="ml-iris" cx="26" cy="32" r="8" stroke={AMBER} /><circle cx="26" cy="32" r="2.5" fill={AMBER} stroke="none" />
    <circle className="ml-rec" cx="12" cy="24" r="2.4" fill={RED} stroke="none" />
  </>,
  radar: <>
    <circle cx="32" cy="32" r="24" /><circle cx="32" cy="32" r="15" opacity=".6" /><circle cx="32" cy="32" r="6" opacity=".6" />
    <g className="ml-turn"><path d="M32 32 L32 8" /><path d="M32 32 L49 15" stroke={AMBER} opacity=".0" /></g>
    <circle className="ml-blip" cx="44" cy="22" r="3" fill={AMBER} stroke="none" /><circle className="ml-blip late" cx="20" cy="42" r="2.6" fill={GREEN} stroke="none" />
  </>,
  devices: <>
    <rect x="22" y="22" width="20" height="20" rx="4" className="ml-pulse" />
    <path d="M28 22 v-8 M36 22 v-8 M28 42 v8 M36 42 v8 M22 28 h-8 M22 36 h-8 M42 28 h8 M42 36 h8" opacity=".8" />
    <circle className="ml-orbit" cx="32" cy="32" r="0" /><circle className="ml-dot a" cx="14" cy="14" r="3" fill={AMBER} stroke="none" /><circle className="ml-dot b" cx="50" cy="50" r="3" fill={GREEN} stroke="none" />
  </>,
  automations: <>
    <path className="ml-bolt" d="M36 6 L18 34 h12 l-4 24 L46 28 H33 z" stroke={AMBER} fill="#3a2a06" />
    <g className="ml-gear-small"><circle cx="48" cy="16" r="5" /><path d="M48 8 v3 M48 21 v3 M40 16 h3 M53 16 h3" /></g>
  </>,
  record: <>
    <rect x="8" y="12" width="48" height="34" rx="6" />
    <path className="ml-play" d="M27 21 v16 l14 -8 z" fill={CYAN} stroke="none" />
    <path d="M8 54 h48" opacity=".35" /><path className="ml-progress" d="M8 54 h48" stroke={AMBER} />
  </>,
  history: <>
    <circle cx="32" cy="32" r="24" />
    <path d="M32 12 v3 M32 49 v3 M12 32 h3 M49 32 h3" opacity=".7" />
    <path className="ml-hand slow" d="M32 32 v-12" stroke={AMBER} /><path className="ml-hand" d="M32 32 l12 0" />
    <circle cx="32" cy="32" r="2.6" fill={CYAN} stroke="none" />
  </>,
  network: <>
    <circle cx="32" cy="14" r="6" className="ml-pulse" /><circle cx="12" cy="48" r="5" /><circle cx="52" cy="48" r="5" /><circle cx="32" cy="50" r="4" opacity=".7" />
    <path d="M32 20 L14 43 M32 20 L50 43 M32 20 V46" opacity=".8" />
    <circle className="ml-ping a" cx="32" cy="14" r="6" stroke={GREEN} strokeWidth="2" /><circle className="ml-ping b" cx="32" cy="14" r="6" stroke={GREEN} strokeWidth="2" />
    <circle className="ml-dot a" cx="12" cy="48" r="2.4" fill={AMBER} stroke="none" /><circle className="ml-dot b" cx="52" cy="48" r="2.4" fill={GREEN} stroke="none" />
  </>,
  system: <>
    <rect x="12" y="8" width="40" height="14" rx="4" /><rect x="12" y="25" width="40" height="14" rx="4" /><rect x="12" y="42" width="40" height="14" rx="4" />
    <circle className="ml-led a" cx="20" cy="15" r="2.4" fill={GREEN} stroke="none" /><circle className="ml-led b" cx="20" cy="32" r="2.4" fill={AMBER} stroke="none" /><circle className="ml-led c" cx="20" cy="49" r="2.4" fill={GREEN} stroke="none" />
    <path className="ml-beat" d="M28 15 h4 l2 -4 l3 8 l2 -4 h5 M28 32 h4 l2 -4 l3 8 l2 -4 h5 M28 49 h4 l2 -4 l3 8 l2 -4 h5" strokeWidth="2" opacity=".8" />
  </>,
  weather: <>
    <g className="ml-gear" style={{ transformOrigin: "22px 22px" }}><circle cx="22" cy="22" r="8" stroke={AMBER} /><path d="M22 5 v6 M22 33 v6 M5 22 h6 M33 22 h6 M10 10 l4 4 M30 30 l4 4 M34 10 l-4 4 M10 34 l4 -4" stroke={AMBER} strokeWidth="3" /></g>
    <path className="ml-pulse" d="M22 52 h26 a8 8 0 0 0 0 -16 a11 11 0 0 0 -21 -2 a9 9 0 0 0 -5 18 z" />
    <path className="ml-draw" d="M28 56 l-2 5 M36 56 l-2 5 M44 56 l-2 5" stroke={CYAN} strokeWidth="2.4" />
  </>,
  hmi: <>
    <rect x="8" y="12" width="48" height="32" rx="4" /><path d="M24 52 h16" /><path d="M32 44 v8" /><path className="ml-pulse" d="M16 30 h8 l3 -7 l5 13 l4 -9 l3 3 h9" strokeWidth="2.4" />
  </>,
  services: <>
    <rect x="9" y="9" width="21" height="21" rx="4" /><rect x="34" y="9" width="21" height="21" rx="4" /><rect x="9" y="34" width="21" height="21" rx="4" /><rect x="34" y="34" width="21" height="21" rx="4" />
    <circle className="ml-led a" cx="19.5" cy="19.5" r="3.2" fill={GREEN} stroke="none" /><circle className="ml-led b" cx="44.5" cy="19.5" r="3.2" fill={GREEN} stroke="none" /><circle className="ml-led c" cx="19.5" cy="44.5" r="3.2" fill={AMBER} stroke="none" /><circle className="ml-led a" cx="44.5" cy="44.5" r="3.2" fill={RED} stroke="none" />
    <path d="M15 26 h9 M40 26 h9 M15 51 h9 M40 51 h9" strokeWidth="2" opacity=".6" />
  </>,
  electrical: <>
    <path d="M4 32 H15 M49 32 H60" stroke={GREEN} className="ml-beat" />
    <circle cx="32" cy="32" r="17" className="ml-pulse" />
    <path d="M36 14 L23 35 H31 L28 50 L42 28 H34 Z" stroke={AMBER} fill={AMBER} fillOpacity=".25" strokeWidth="2.6" className="ml-bolt" />
  </>,
  alarmPanels: <>
    <path d="M32 6 L52 14 V32 C52 44 43 53 32 58 C21 53 12 44 12 32 V14 Z" className="ml-pulse" />
    <path d="M22 33 L29 40 L43 24" stroke={GREEN} strokeWidth="3.2" className="ml-draw" />
    <circle className="ml-ping a" cx="32" cy="32" r="6" stroke={AMBER} strokeWidth="2" /><circle className="ml-ping b" cx="32" cy="32" r="6" stroke={AMBER} strokeWidth="2" />
  </>,
  drawSite: <>
    <path className="ml-draw" d="M8 54 V26 L32 8 L56 26 V54 Z" />
    <path d="M8 54 H56 M25 54 V38 H39 V54" opacity=".8" />
    <path d="M32 22 v6 M26 30 h12" stroke={AMBER} strokeWidth="2.4" opacity=".9" />
    <circle className="ml-dot a" cx="50" cy="12" r="3" fill={AMBER} stroke="none" /><circle className="ml-dot b" cx="14" cy="14" r="2.4" fill={GREEN} stroke="none" />
  </>,
  drawAlarm: <>
    <path d="M32 6 L52 14 V32 C52 44 43 53 32 58 C21 53 12 44 12 32 V14 Z" opacity=".55" />
    <circle cx="22" cy="24" r="4" className="ml-pulse" /><circle cx="44" cy="22" r="4" /><circle cx="32" cy="44" r="4" />
    <path className="ml-beat" d="M26 25 L40 23 M24 28 L30 40 M41 26 L34 40" strokeWidth="2" />
    <circle className="ml-dot a" cx="44" cy="22" r="2" fill={AMBER} stroke="none" /><circle className="ml-dot b" cx="32" cy="44" r="2" fill={GREEN} stroke="none" />
  </>,
  drawElectrical: <>
    <path d="M6 32 H18 M46 32 H58" /><rect x="18" y="22" width="28" height="20" rx="4" className="ml-pulse" />
    <path className="ml-beat" d="M26 36 L30 28 L34 36 L38 28" stroke={AMBER} strokeWidth="2.4" />
    <path d="M12 12 H24 L28 18 M52 12 H40 L36 18 M12 52 H24 L28 46 M52 52 H40 L36 46" opacity=".6" strokeWidth="2" />
    <circle className="ml-dot a" cx="12" cy="12" r="2.6" fill={GREEN} stroke="none" /><circle className="ml-dot b" cx="52" cy="52" r="2.6" fill={AMBER} stroke="none" />
  </>,
  drawNetwork: <>
    <rect x="22" y="8" width="20" height="12" rx="3" className="ml-pulse" />
    <rect x="6" y="44" width="16" height="12" rx="3" /><rect x="42" y="44" width="16" height="12" rx="3" />
    <path className="ml-draw" d="M32 20 V32 M32 32 H14 V44 M32 32 H50 V44" />
    <circle className="ml-led a" cx="28" cy="14" r="1.8" fill={GREEN} stroke="none" /><circle className="ml-led b" cx="34" cy="14" r="1.8" fill={AMBER} stroke="none" />
    <circle className="ml-dot a" cx="14" cy="50" r="2.2" fill={GREEN} stroke="none" /><circle className="ml-dot b" cx="50" cy="50" r="2.2" fill={AMBER} stroke="none" />
  </>,
  drawSolar: <>
    <path d="M8 46 L18 22 H52 L42 46 Z" className="ml-pulse" /><path d="M13 34 H47 M30 22 L22 46 M42 22 L33 46" opacity=".7" strokeWidth="2" />
    <circle cx="50" cy="12" r="5" stroke={AMBER} /><path d="M50 2 v3 M60 12 h-3 M57 5 l-2 2 M43 5 l2 2" stroke={AMBER} strokeWidth="2" />
    <path className="ml-draw" d="M25 46 V54 H46" stroke={GREEN} /><circle className="ml-dot a" cx="46" cy="54" r="2.6" fill={GREEN} stroke="none" />
  </>,
  configuration: <>
    <g className="ml-gear"><circle cx="32" cy="32" r="9" /><path d="M32 8 v9 M32 47 v9 M8 32 h9 M47 32 h9 M15 15 l6 6 M43 43 l6 6 M49 15 l-6 6 M21 43 l-6 6" strokeWidth="5" /></g>
    <circle cx="32" cy="32" r="3" fill={AMBER} stroke="none" />
  </>,
};

/** Every kind of logo there is. */
export const LOGO_KINDS = Object.keys(DRAWINGS) as LogoKind[];

/** A menu's title with its logo beside it. */
/** A small logo for the title of a dialog; the title keeps its own text for readers of the screen. */
export function DialogLogo({ kind }: { kind: LogoKind }) {
  return <span className="dialog-logo"><MenuLogo kind={kind} size={30} /></span>;
}

export function MenuTitle({ kind, children }: { kind: LogoKind; children: React.ReactNode }) {
  return <div className="menu-title"><MenuLogo kind={kind} /><div className="menu-title-text">{children}</div></div>;
}

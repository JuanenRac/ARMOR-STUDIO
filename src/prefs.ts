/**
 * The preferences of the person at the console: how the help is given (guided tours, hover hints), how the page moves and how dense it is, where it opens and what it announces.
 * They belong to the browser (a phone and a desk do not want the same), are read with the same suspicion as the rest of the browser's storage, and are applied to the page as attributes
 * of <html> so that every style sheet can follow them. The store is a plain module, read from anywhere and watched by components.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { useSyncExternalStore } from "react";
import type { View } from "./domain";
import { UX } from "./ux/config";

export const PREFS_KEY = "armor-studio-prefs-v1";
export const TOOLTIP_MODES = ["off", "text", "rich"] as const;
export const MOTION_MODES = ["full", "reduced", "off"] as const;
export const DENSITIES = ["comfortable", "compact"] as const;
export type TooltipMode = (typeof TOOLTIP_MODES)[number];
export type MotionMode = (typeof MOTION_MODES)[number];
export type Density = (typeof DENSITIES)[number];
/** Where Studio opens: a menu, or the one the person was in last. */
export type StartView = View | "last";
export const ASSISTANT_SIZES = ["small", "normal", "large"] as const;
export type AssistantSize = (typeof ASSISTANT_SIZES)[number];

export const VIEWS: readonly View[] = ["overview", "weather", "alarms", "alarmPanels", "cameras", "radar", "inverters", "batteries", "electrical", "devices", "automations", "record", "history", "network", "hmi", "services", "siteDesigner", "electricalDesigner", "networkDesigner", "alarmDesigner", "solarDesigner", "system", "configuration"];

export type Prefs = {
  /** The guided tours are offered (the first visit starts the welcome one, the Help and the preferences list them). */
  tutorial: boolean;
  /** A first visit starts the welcome tour by itself. */
  tourAutoStart: boolean;
  /** The tours that were seen to the end (or skipped on purpose). */
  toursDone: string[];
  tooltips: TooltipMode;
  /** How long the pointer rests on a control before its hint appears, in milliseconds. */
  tooltipDelay: number;
  motion: MotionMode;
  density: Density;
  /** The size of the text, in percent. */
  textScale: number;
  startView: StartView;
  /** The menu the person was in last, kept for `startView: "last"`. */
  lastView: View;
  /** The mascot that guides from menu to menu. */
  assistant: boolean;
  /** The mascot stays where it is: it is not dragged and it does not follow the menus. */
  assistantPinned: boolean;
  assistantSize: AssistantSize;
  /** Its bubble opens by itself when the menu changes. */
  assistantAutoOpen: boolean;
  /** The mascot reads aloud what its bubble says (with the voice of the alarms; off by default). */
  assistantSpeak: boolean;
  /** The step-by-step tours have their own mascot in the card of each step (it can also be hidden from the tour). */
  tourMascot: boolean;
  /** The tours read each step aloud (off by default; the tour has its own button for it). */
  tourSpeak: boolean;
  /** Where the person put it, as a fraction of the window (null: it follows the menu). */
  assistantX: number | null;
  assistantY: number | null;
  /** A new critical alarm is heard. */
  alertSound: boolean;
  /** A new critical alarm is shown as a notification of the browser. */
  alertNotifications: boolean;
  /** The design aids are shown: the starting points of the alarm drawing and the coverage check of the site plan (off by default). */
  designAids: boolean;
  /** How much the coverage check shrinks every radar's range and angle, in percent. */
  coverageMargin: number;
  /** The coverage check looks at each floor on its own (off: only the ground floor). */
  coverageFloors: boolean;
  /** The coverage check takes the mounting height and tilt of the radars into account (off: flat). */
  coverage3d: boolean;
  /** The coverage check paints only the unseen part of the blind squares next to a radar (off: whole squares). */
  coverageRefine: boolean;
  /** The 3D view draws the field of each radar and camera as a cone (off by default). */
  coverageCones: boolean;
  /** The sign-in refuses an address outside the house network that uses plain http (off: it only warns). */
  refuseRemoteHttp: boolean;
  /** The one-key shortcuts of the console (? for the Help, B for the menu) are on. */
  shortcuts: boolean;
};

export const DEFAULT_PREFS: Prefs = {
  tutorial: true, tourAutoStart: true, toursDone: [], tooltips: "rich", tooltipDelay: 450, motion: "full", density: "comfortable", textScale: 100,
  startView: "overview", lastView: "overview", assistant: true, assistantPinned: false, assistantSize: "normal", assistantAutoOpen: true, assistantSpeak: false, tourMascot: true, tourSpeak: false, assistantX: null, assistantY: null, alertSound: true, alertNotifications: true, designAids: false, coverageMargin: 10, coverageFloors: false, coverage3d: false, coverageRefine: false, coverageCones: false, refuseRemoteHttp: UX.signIn.refuseRemoteHttpDefault, shortcuts: UX.shortcuts.enabledDefault,
};

export const LIMITS = { tooltipDelay: [150, 1500], textScale: [85, 130], coverageMargin: [0, 30], tours: 40 } as const;
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const oneOf = <T extends string>(list: readonly T[], value: unknown, fallback: T): T => (typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : fallback);

/** The place of the mascot: both fractions of the window, or neither. */
const fraction = (x: unknown, y: unknown): { assistantX: number | null; assistantY: number | null } =>
  typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y) ? { assistantX: clamp(x, 0, 1), assistantY: clamp(y, 0, 1) } : { assistantX: null, assistantY: null };

/** Read stored preferences: anything that is not what it should be falls back to its default, and nothing the page did not write is trusted. */
export function parsePrefs(raw: string | null): Prefs {
  let data: unknown;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = null; }
  const source = typeof data === "object" && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  const bool = (key: keyof Prefs, fallback: boolean): boolean => (typeof source[key] === "boolean" ? (source[key] as boolean) : fallback);
  const number = (key: keyof Prefs, fallback: number, [low, high]: readonly [number, number]): number => (typeof source[key] === "number" && Number.isFinite(source[key]) ? clamp(Math.round(source[key] as number), low, high) : fallback);
  const done = Array.isArray(source.toursDone) ? [...new Set(source.toursDone.filter((item): item is string => typeof item === "string" && /^[a-z][a-z0-9-]{0,31}$/.test(item)))].slice(0, LIMITS.tours) : [];
  const start = source.startView === "last" ? "last" : oneOf(VIEWS, source.startView, DEFAULT_PREFS.startView as View);
  return {
    tutorial: bool("tutorial", DEFAULT_PREFS.tutorial), tourAutoStart: bool("tourAutoStart", DEFAULT_PREFS.tourAutoStart), toursDone: done,
    tooltips: oneOf(TOOLTIP_MODES, source.tooltips, DEFAULT_PREFS.tooltips), tooltipDelay: number("tooltipDelay", DEFAULT_PREFS.tooltipDelay, LIMITS.tooltipDelay),
    motion: oneOf(MOTION_MODES, source.motion, DEFAULT_PREFS.motion), density: oneOf(DENSITIES, source.density, DEFAULT_PREFS.density), textScale: number("textScale", DEFAULT_PREFS.textScale, LIMITS.textScale),
    startView: start, lastView: oneOf(VIEWS, source.lastView, DEFAULT_PREFS.lastView), assistant: bool("assistant", DEFAULT_PREFS.assistant), assistantPinned: bool("assistantPinned", DEFAULT_PREFS.assistantPinned), assistantSize: oneOf(ASSISTANT_SIZES, source.assistantSize, DEFAULT_PREFS.assistantSize),
    assistantAutoOpen: bool("assistantAutoOpen", DEFAULT_PREFS.assistantAutoOpen), assistantSpeak: bool("assistantSpeak", DEFAULT_PREFS.assistantSpeak), tourMascot: bool("tourMascot", DEFAULT_PREFS.tourMascot), tourSpeak: bool("tourSpeak", DEFAULT_PREFS.tourSpeak), ...fraction(source.assistantX, source.assistantY), alertSound: bool("alertSound", DEFAULT_PREFS.alertSound), alertNotifications: bool("alertNotifications", DEFAULT_PREFS.alertNotifications), designAids: bool("designAids", DEFAULT_PREFS.designAids), coverageMargin: number("coverageMargin", DEFAULT_PREFS.coverageMargin, LIMITS.coverageMargin), coverageFloors: bool("coverageFloors", DEFAULT_PREFS.coverageFloors), coverage3d: bool("coverage3d", DEFAULT_PREFS.coverage3d), coverageRefine: bool("coverageRefine", DEFAULT_PREFS.coverageRefine), coverageCones: bool("coverageCones", DEFAULT_PREFS.coverageCones), refuseRemoteHttp: bool("refuseRemoteHttp", DEFAULT_PREFS.refuseRemoteHttp), shortcuts: bool("shortcuts", DEFAULT_PREFS.shortcuts),
  };
}

export const serializePrefs = (prefs: Prefs): string => JSON.stringify(prefs);

/** The menu Studio opens at. */
export const openingView = (prefs: Prefs): View => (prefs.startView === "last" ? prefs.lastView : prefs.startView);

/** Put the preferences on the page: the motion, the density and the size of the text are attributes and a size of <html>, followed by the style sheets. */
export function applyPrefs(prefs: Prefs, root: HTMLElement | undefined = typeof document === "undefined" ? undefined : document.documentElement): void {
  if (!root) return;
  root.dataset.motion = prefs.motion;
  root.dataset.density = prefs.density;
  root.dataset.tooltips = prefs.tooltips;
  root.style.fontSize = prefs.textScale === 100 ? "" : `${prefs.textScale}%`;
}

// ---- the store ----
let current: Prefs | null = null;
const listeners = new Set<() => void>();

const load = (): Prefs => {
  try { return parsePrefs(window.localStorage.getItem(PREFS_KEY)); } catch { return parsePrefs(null); }
};

export function getPrefs(): Prefs {
  if (current === null) current = load();
  return current;
}

export function setPrefs(patch: Partial<Prefs>): Prefs {
  current = parsePrefs(JSON.stringify({ ...getPrefs(), ...patch }));
  try { window.localStorage.setItem(PREFS_KEY, serializePrefs(current)); } catch { /* storage may be blocked: the preferences last until the page is closed */ }
  applyPrefs(current);
  listeners.forEach(listener => listener());
  return current;
}

export const resetPrefs = (): Prefs => setPrefs({ ...DEFAULT_PREFS, toursDone: [] });

/** Mark a tour seen (or, with `false`, forget that it was). */
export function markTour(id: string, seen = true): Prefs {
  const rest = getPrefs().toursDone.filter(item => item !== id);
  return setPrefs({ toursDone: seen ? [...rest, id] : rest });
}

export function subscribePrefs(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The preferences as a hook: the component draws again when they change. */
export const usePrefs = (): Prefs => useSyncExternalStore(subscribePrefs, getPrefs, getPrefs);

/** For tests: forget what was read so that the next read goes to the storage again. */
export function reloadPrefs(): void { current = null; }

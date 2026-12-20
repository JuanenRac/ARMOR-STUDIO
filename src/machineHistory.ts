/**
 * The short history of the machine that this window keeps for itself: every answer of the server's /api/v1/system/metrics is one sample, and from the last few minutes of them the
 * System menu draws the traffic of each network card and the use of each disk (the server's own history holds only the totals). Nothing is made up: a card or a disk that
 * a sample does not list has a gap there, a rate the server could not measure yet (the first sample) is a gap, and nothing is stored anywhere but in the memory of this window.
 * Plain data and pure functions, tested apart from React.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { MachineMetrics } from "./api";

/** How many samples are kept (the server answers every two seconds: five minutes). */
export const MACHINE_HISTORY_KEEP = 150;

export type CardSeries = { rx: Array<number | null>; tx: Array<number | null> };
export type MachineHistory = {
  /** The time of each sample, as the server stamped it (at_ms). */
  times: number[];
  cards: Record<string, CardSeries>;
  /** The share of each disk that is used, in percent, by the device that holds it. */
  disks: Record<string, Array<number | null>>;
  /** The mount of each disk, to name its chart. */
  mounts: Record<string, string>;
};

export const emptyMachineHistory = (): MachineHistory => ({ times: [], cards: {}, disks: {}, mounts: {} });

const usedPercent = (used: number, total: number): number | null => (total > 0 ? Math.round(1000 * Math.max(0, Math.min(used, total)) / total) / 10 : null);

/** Adds a sample. The same sample twice (the same at_ms) or an older one is ignored; what falls out of the window goes away, and so does a card or a disk that has no value left. */
export function appendMachineSample(history: MachineHistory, sample: Pick<MachineMetrics, "at_ms" | "network" | "disks">, keep = MACHINE_HISTORY_KEEP): MachineHistory {
  const last = history.times[history.times.length - 1];
  if (last !== undefined && sample.at_ms <= last) return history;
  const times = [...history.times, sample.at_ms];
  const cards: Record<string, CardSeries> = {};
  const names = new Set([...Object.keys(history.cards), ...sample.network.map(card => card.name)]);
  for (const name of names) {
    const now = sample.network.find(card => card.name === name);
    const before = history.cards[name] ?? { rx: new Array<number | null>(history.times.length).fill(null), tx: new Array<number | null>(history.times.length).fill(null) };
    cards[name] = { rx: [...before.rx, now ? now.rx_bps : null], tx: [...before.tx, now ? now.tx_bps : null] };
  }
  const disks: Record<string, Array<number | null>> = {};
  const mounts: Record<string, string> = { ...history.mounts };
  const devices = new Set([...Object.keys(history.disks), ...sample.disks.map(disk => disk.device)]);
  for (const device of devices) {
    const now = sample.disks.find(disk => disk.device === device);
    if (now) mounts[device] = now.mount;
    disks[device] = [...(history.disks[device] ?? new Array<number | null>(history.times.length).fill(null)), now ? usedPercent(now.used, now.total) : null];
  }
  const cut = Math.max(0, times.length - keep);
  const trim = <T,>(values: T[]): T[] => (cut ? values.slice(cut) : values);
  const outCards: Record<string, CardSeries> = {};
  for (const [name, series] of Object.entries(cards)) {
    const rx = trim(series.rx), tx = trim(series.tx);
    if (rx.some(value => value !== null) || tx.some(value => value !== null)) outCards[name] = { rx, tx };
  }
  const outDisks: Record<string, Array<number | null>> = {};
  const outMounts: Record<string, string> = {};
  for (const [device, values] of Object.entries(disks)) {
    const cutValues = trim(values);
    if (cutValues.some(value => value !== null)) { outDisks[device] = cutValues; outMounts[device] = mounts[device]; }
  }
  return { times: trim(times), cards: outCards, disks: outDisks, mounts: outMounts };
}

/** The names of the cards to draw: the ones that carry or carried traffic in the window, those that are up first, by name. */
export function cardsToDraw(history: MachineHistory, up: ReadonlySet<string>, limit = 6): string[] {
  const carried = (name: string) => [...history.cards[name].rx, ...history.cards[name].tx].some(value => value !== null && value > 0);
  return Object.keys(history.cards).filter(name => up.has(name) || carried(name)).sort((a, b) => Number(up.has(b)) - Number(up.has(a)) || a.localeCompare(b)).slice(0, limit);
}

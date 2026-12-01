/**
 * The sun hours of the place of the installation, for the estimate of the Solar Designer. The place is the one chosen in the Weather menu (kept in the server, or in this browser);
 * without one nothing is asked of the Internet. The radiation of the last three whole years comes from Open-Meteo (the archive), day by day, and is turned into peak sun hours a day
 * (3.6 MJ a square metre is one hour) for each month, the year and its worst month. It is the radiation on a horizontal surface.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D). GPL-3.0-or-later.
 */
import { useEffect, useState } from "react";
import { getPreferences } from "../api";
import { getJson, radiationUrl } from "../weather/api";
import { parsePlace, type Place } from "../weather/model";
import type { SiteSun } from "./simulate";

const WEATHER_KEY = "armor-studio-weather-v1";
const CACHE_KEY = "armor-studio-sun-v1";
const YEARS = 3;
/** A month with fewer days of data than this is not trusted, and then neither is the year. */
const MONTH_MIN_DAYS = 20;

export type SunState =
  | { status: "off" | "loading" | "no_place" | "error" }
  | { status: "ok"; sun: SiteSun; place: string; firstYear: number; lastYear: number };

const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {});

/** Twelve monthly means, the mean of the year and the worst month; undefined when the figures are not twelve whole months. */
export function siteSunOf(months: unknown): SiteSun | undefined {
  if (!Array.isArray(months) || months.length !== 12 || !months.every((value): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 12)) return undefined;
  const days = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const average = months.reduce((total, value, index) => total + value * days[index], 0) / 365.25;
  return { average, low: Math.min(...months), months: [...months] };
}

/** The answer of the archive (`daily.time` and `daily.shortwave_radiation_sum` in MJ a square metre), month by month. */
export function parseRadiation(json: unknown): SiteSun | undefined {
  const daily = record(record(json).daily);
  const time = Array.isArray(daily.time) ? daily.time : [], radiation = Array.isArray(daily.shortwave_radiation_sum) ? daily.shortwave_radiation_sum : [];
  const total = new Array<number>(12).fill(0), count = new Array<number>(12).fill(0);
  time.forEach((day, index) => {
    const value: unknown = radiation[index], month = typeof day === "string" ? Number(day.slice(5, 7)) - 1 : -1;
    if (month < 0 || month > 11 || !Number.isInteger(month) || typeof value !== "number" || !Number.isFinite(value) || value < 0) return;
    total[month] += value; count[month] += 1;
  });
  return count.every(days => days >= MONTH_MIN_DAYS) ? siteSunOf(total.map((sum, index) => sum / count[index] / 3.6)) : undefined;
}

function localPlace(): Place | null {
  try {
    const saved = record(JSON.parse(window.localStorage.getItem(WEATHER_KEY) ?? "null"));
    return saved.enabled === true ? parsePlace(saved.place) : null;
  } catch { return null; }
}

/** The place of the weather: the choice of the account wins (also when it was cleared); without one, what this browser remembers. */
export async function weatherPlaceOf(origin: string): Promise<Place | null> {
  try {
    const saved = (await getPreferences(origin)).weatherPlace;
    if (saved !== undefined) return saved ? parsePlace({ name: saved.name, latitude: saved.lat, longitude: saved.lon }) : null;
  } catch { /* the choice of this browser stands when the server cannot be asked */ }
  return localPlace();
}

async function sunOfPlace(place: Place, firstYear: number, lastYear: number, signal: AbortSignal): Promise<SiteSun | undefined> {
  const key = `${place.latitude},${place.longitude},${firstYear}-${lastYear}`;
  try {
    const cached = record(JSON.parse(window.localStorage.getItem(CACHE_KEY) ?? "null"));
    const sun = cached.key === key ? siteSunOf(cached.months) : undefined;
    if (sun) return sun;
  } catch { /* read again */ }
  const sun = parseRadiation(await getJson(radiationUrl(place, firstYear, lastYear), signal, 20000));
  if (sun) { try { window.localStorage.setItem(CACHE_KEY, JSON.stringify({ key, months: sun.months })); } catch { /* asked again next time */ } }
  return sun;
}

/** The sun of the site, asked once while the estimate is on screen. Without a server address nothing is asked at all. */
export function useSiteSun(origin: string | undefined): SunState {
  const [state, setState] = useState<SunState>({ status: origin === undefined ? "off" : "loading" });
  useEffect(() => {
    if (origin === undefined) { setState({ status: "off" }); return; }
    const control = new AbortController();
    const lastYear = new Date().getFullYear() - 1, firstYear = lastYear - YEARS + 1;
    const say = (next: SunState) => { if (!control.signal.aborted) setState(next); };
    say({ status: "loading" });
    void (async () => {
      try {
        const place = await weatherPlaceOf(origin);
        if (!place) { say({ status: "no_place" }); return; }
        if (control.signal.aborted) return;
        const sun = await sunOfPlace(place, firstYear, lastYear, control.signal);
        say(sun ? { status: "ok", sun, place: place.name, firstYear, lastYear } : { status: "error" });
      } catch { say({ status: "error" }); }
    })();
    return () => control.abort();
  }, [origin]);
  return state;
}

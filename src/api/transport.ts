// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import manifest from "../../package.json";
import { recordCall } from "../callStats";
export const endpoint = (origin: string, suffix: string) => origin.replace(/\/$/, "") + suffix;
export const localSession = { credentials: "include" as const };
/**
 * Every call of the console to the server gives up after a while. A browser keeps only a few connections open to one address, and a call that is never
 * answered would wait for ever behind them - the buttons would seem dead until the page is reloaded.
 */
export const CALL_TIMEOUT_MS = 30_000;
/** What Studio says it is on every call (`X-Armor-Client`), so that the server's history of connections can tell it from the phone and from the other clients. Only informative. */
export const CLIENT_NAME = `studio/${manifest.version}`;
export const timedFetch = (url: string, init: RequestInit = {}): Promise<Response> => {
  const headers = new Headers(init.headers);
  if (!headers.has("X-Armor-Client")) headers.set("X-Armor-Client", CLIENT_NAME);
  const started = performance.now(), method = init.method ?? "GET";
  // every call is counted by the shape of its route and its status (see callStats.ts); a call that never got an answer is status 0
  return fetch(url, { ...init, headers, signal: init.signal ?? AbortSignal.timeout(CALL_TIMEOUT_MS) }).then(
    response => { recordCall(method, url, response.status, performance.now() - started); return response; },
    (error: unknown) => { recordCall(method, url, 0, performance.now() - started); throw error; },
  );
};
/** Who the refusal says has the group busy: the text of `busy_by`, or nothing when it is missing or empty. */
export const busyByOf = (parsed: { busy_by?: unknown }): string | undefined => (typeof parsed.busy_by === "string" && parsed.busy_by.trim() ? parsed.busy_by.trim().slice(0, 80) : undefined);
/** A file name as a header can carry it: a browser refuses to send a header with letters outside Latin-1, and that used to look like a lost network. */
export const headerName = (name: string): string => name.replace(/[^\x20-\x7e]/g, "_");
/** An answer the server refused, with the stable `code` that says why. */
export class ApiError extends Error {
  /** `busyBy` is who has the group of a battery in the service mode busy (the `busy_by` of the refusal), when the server names them. */
  constructor(readonly status: number, readonly code: string, readonly busyBy?: string) { super(`${status} ${code}`); }
}
/** The refusal in an answer that is not ok, as an ApiError: the machine code the server gave (`code`, or an `error` that is one), or "forbidden" for 401 and 403, or "generic". For the calls that do not go through `userCall`. */
export async function refusal(response: Response): Promise<ApiError> {
  const parsed = await response.json().catch(() => ({})) as { code?: unknown; error?: unknown; busy_by?: unknown };
  const machine = typeof parsed.error === "string" && /^[a-z_]+(:\d+)?$/.test(parsed.error) ? parsed.error : undefined;
  return new ApiError(response.status, typeof parsed.code === "string" ? parsed.code : machine ?? (response.status === 403 || response.status === 401 ? "forbidden" : "generic"), busyByOf(parsed));
}
/** Set by the app: asks the person for their password (or a code) again and says whether they proved themselves. Critical actions from outside the house ask for it (see ElevationHost). */
let elevationAsker: ((origin: string) => Promise<boolean>) | null = null;
export const setElevationAsker = (asker: ((origin: string) => Promise<boolean>) | null): void => { elevationAsker = asker; };
/** Asks the person to prove themselves again, for a call that is not made through `userCall` (an upload). False when they did not, or when nothing can ask. */
export const askElevation = (origin: string): Promise<boolean> => (elevationAsker ? elevationAsker(origin) : Promise.resolve(false));
export async function userCall<T>(origin: string, method: string, route: string, body?: unknown, retried = false, extraHeaders?: Record<string, string>): Promise<T> {
  const response = await timedFetch(endpoint(origin, route), {
    method, headers: { Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(extraHeaders ?? {}) }, ...localSession,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return undefined as T;
  const parsed = await response.json().catch(() => ({})) as { code?: string; error?: string; busy_by?: unknown } & T;
  // The administration answers `{ error: "a_code" }` (some of them with a line number, "invalid_line:3"); the users' answers carry a separate `code`.
  const machine = typeof parsed.error === "string" && /^[a-z_]+(:\d+)?$/.test(parsed.error) ? parsed.error : undefined;
  if (!response.ok) {
    if (response.status === 403 && parsed.code === "elevation_required" && !retried && elevationAsker && await elevationAsker(origin)) return userCall<T>(origin, method, route, body, true, extraHeaders);
    throw new ApiError(response.status, parsed.code ?? machine ?? (response.status === 403 || response.status === 401 ? "forbidden" : "generic"), busyByOf(parsed));
  }
  return parsed;
}

/**
 * Runtime configuration for A.R.M.O.R. Studio.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { ARMOR_PORTS } from "./api/contract/armor-ports";

export const DEFAULT_SERVER_ORIGIN = `http://127.0.0.1:${ARMOR_PORTS.server}`;

/** Accept only a plain http(s) origin: no credentials, path, query or fragment. */
export function parseServerOrigin(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) return null;
    return url.origin;
  } catch { return null; }
}

/**
 * The server origin a deployment wants Studio to start with. The static host
 * serves it as /armor-config.json, so one build can run on any test bench or
 * installation. Returns null when the file is absent or invalid.
 */
export async function loadDeploymentOrigin(fetcher: typeof fetch = fetch, here: string | undefined = typeof window === "undefined" ? undefined : window.location.origin): Promise<string | null> {
  try {
    const response = await fetcher("/armor-config.json", { headers: { Accept: "application/json" }, cache: "no-store" });
    if (!response.ok) return null;
    const value = (await response.json() as { serverOrigin?: unknown }).serverOrigin;
    // "same-origin": the server is whatever answers at the address this page was opened with (the container's nginx proxies /api/ to it).
    if (value === "same-origin") return here ? parseServerOrigin(here) : null;
    return parseServerOrigin(value);
  } catch { return null; }
}

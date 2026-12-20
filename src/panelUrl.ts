/**
 * The address of a node's own web panel (port 80 is left out). Only the numbers the server validated as an IPv4 address and a port reach here.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
export const panelUrl = (panel: { ip: string; port: number; scheme?: "http" | "https" }): string => {
  const scheme = panel.scheme ?? "http";
  return `${scheme}://${panel.ip}${panel.port === (scheme === "https" ? 443 : 80) ? "" : `:${panel.port}`}/`;
};

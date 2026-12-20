/**
 * Keeps the solar drawing on the server, the way the other drawings are kept (see useDesignSync): loads it when Studio starts (the first browser to open uploads its own), saves every
 * change a moment after it is made, and picks up what another browser saved. A server from before the Solar Designer has no such route: the drawing then stays in this browser.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { readSolarDesign, saveSolarDesign } from "../api";
import { useDesignSync, type DesignAdapter, type SyncStatus } from "../useDesignSync";
import type { Design } from "./model";
import { applySolarDoc, buildSolarDoc, solarKey } from "./sync";

export type { SyncStatus };

export const solarAdapter: DesignAdapter<Design> = {
  kind: "solar",
  legacyKey: "armor-studio-solar-v1",
  read: async origin => { const document = await readSolarDesign(origin); return { revision: document.revision, doc: document.solar_design }; },
  save: async (origin, revision, doc) => {
    const saved = await saveSolarDesign(origin, revision, doc);
    return "revision" in saved ? saved : { conflict: { revision: saved.conflict.revision, doc: saved.conflict.solar_design } };
  },
  build: buildSolarDoc,
  parse: applySolarDoc,
  key: solarKey,
};

export const useSolarSync = (options: { origin: string; enabled: boolean; persist: boolean; design: Design; apply: (next: Design) => void; onConflict: () => void }): SyncStatus =>
  useDesignSync(solarAdapter, options);

// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import type { EnergyCheckAnswer, EnergyHistoryAnswer, EnergySubjects, EnergyTopology, EnergyTopologyView } from "./contract/armor-rest";
import { endpoint, localSession, refusal, timedFetch, userCall } from "./transport";
// ---- the long-term energy accounting (what batteries, inverters and grid meters took and gave) ---------------------------------------------
export const readEnergySubjects = (origin: string) => userCall<EnergySubjects>(origin, "GET", "/api/v1/energy/subjects");
export type EnergyQuestion = { kind: "battery" | "inverter" | "grid"; subject: string; step: EnergyHistoryAnswer["step"]; from: number; compare?: boolean };
const energyRoute = (question: EnergyQuestion, csv: boolean): string => {
  const query = new URLSearchParams({ kind: question.kind, subject: question.subject, step: question.step, from: String(question.from) });
  if (question.compare) query.set("compare", "1");
  if (csv) query.set("format", "csv");
  return `/api/v1/energy/history?${query}`;
};
/** Whose each battery source and inverter path is; a change takes effect from a full hour on. */
export const readEnergyTopology = (origin: string) => userCall<EnergyTopologyView>(origin, "GET", "/api/v1/energy/topology");
export const saveEnergyTopology = (origin: string, revision: number, topology: EnergyTopology) => userCall<EnergyTopologyView>(origin, "PUT", "/api/v1/energy/topology", { revision, topology });
export const readEnergyCheck = (origin: string) => userCall<EnergyCheckAnswer>(origin, "GET", "/api/v1/energy/topology/check");
/** The whole energy history as the compressed file the server makes. */
export async function readEnergyExport(origin: string): Promise<Blob> {
  const response = await timedFetch(endpoint(origin, "/api/v1/energy/export"), { headers: { Accept: "application/gzip" }, ...localSession, signal: AbortSignal.timeout(300_000) });
  if (!response.ok) throw await refusal(response);
  return response.blob();
}
export const readEnergyHistory = (origin: string, question: EnergyQuestion) => userCall<EnergyHistoryAnswer>(origin, "GET", energyRoute(question, false));
/** The same periods as a CSV text, to be saved as a file. */
export async function readEnergyCsv(origin: string, question: EnergyQuestion): Promise<string> {
  const response = await timedFetch(endpoint(origin, energyRoute(question, true)), { headers: { Accept: "text/csv" }, ...localSession });
  if (!response.ok) throw await refusal(response);
  return response.text();
}

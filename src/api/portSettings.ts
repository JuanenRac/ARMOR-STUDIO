/**
 * Changing the settings a solar node keeps for a battery port (chemistry, nominal voltage, cell limits). Nothing is sent to the battery. See ARMOR-SERVER src/routes/port_settings.ts.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { userCall } from "./transport";

export type PortChemistry = "lfp" | "lto" | "li-ion";
export type PortLimits = { low_alarm_mv: number; low_warn_mv: number; high_warn_mv: number; high_alarm_mv: number };
export type PortSettingsRequest = { node: string; device: string; chemistry: PortChemistry; nominal_v: 0 | 12 | 24 | 48; cell_limits: PortLimits };
export type PortSettingsOrder = Omit<PortSettingsRequest, "nominal_v" | "cell_limits"> & { id: string; nominal_v: number; cell_limits?: PortLimits; state: "waiting" | "accepted" | "refused" | "no_answer"; refusal?: string; restart_needed?: boolean; at_ms: number; by: string };

export const readPortSettings = (origin: string) => userCall<{ enabled: boolean; orders: PortSettingsOrder[] }>(origin, "GET", "/api/v1/solar/port-settings");
export const sendPortSettings = (origin: string, request: PortSettingsRequest) => userCall<PortSettingsOrder>(origin, "POST", "/api/v1/solar/port-settings", request);

/** The usual limits of each chemistry, as the node has them (ARMOR-NODE-SOLAR core/solar_config.hpp). */
export const CHEMISTRY_LIMITS: Record<PortChemistry, PortLimits> = {
  lfp: { low_alarm_mv: 2800, low_warn_mv: 3000, high_warn_mv: 3550, high_alarm_mv: 3650 },
  lto: { low_alarm_mv: 1800, low_warn_mv: 2000, high_warn_mv: 2700, high_alarm_mv: 2800 },
  "li-ion": { low_alarm_mv: 3000, low_warn_mv: 3300, high_warn_mv: 4150, high_alarm_mv: 4200 },
};

export const limitsInOrder = (l: PortLimits): boolean =>
  [l.low_alarm_mv, l.low_warn_mv, l.high_warn_mv, l.high_alarm_mv].every(v => Number.isInteger(v) && v >= 1500 && v <= 4500)
  && l.low_alarm_mv <= l.low_warn_mv && l.low_warn_mv < l.high_warn_mv && l.high_warn_mv <= l.high_alarm_mv;

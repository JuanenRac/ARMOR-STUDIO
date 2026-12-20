// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { userCall } from "./transport";
export type Severity = "critical" | "high" | "warning";
export type Alarm = {
  id: string; key: string; source: { type: "node" | "camera" | "device" | "solar" | "electrical" | "network" | "alarm"; id: string }; severity: Severity; code: string;
  raised_at: string; acknowledged_at?: string; acknowledged_by?: string; cleared_at?: string;
  /** A person said it was a false alarm (true) or that it was not (false), and who; absent: nobody said. */
  false_alarm?: boolean; false_alarm_by?: string;
  /** The facts the server attached (which device, which port, what the numbers were). */
  detail?: Record<string, string | number | boolean>;
  /** The notice level, 1 to 10 (10 the most serious). */
  level?: number;
  /** Battery alarms only: it must not call for attention (no sound, voice, pop-up, blinking or red), only a discreet mark. */
  quiet?: "new" | "known" | "silenced";
};
/** Where an alarm can come from: the same closed list as the server and the contract. */
export type AlarmSourceType = "node" | "camera" | "device" | "solar" | "electrical" | "network" | "alarm";
/** A fault of a battery's electronics is never discreet: it is announced, shown in the notice at the top and counted like any other alarm. */
export const heardAlarm = (alarm: Alarm): Alarm => {
  if (alarm.code !== "solar_battery_fault" || !alarm.quiet) return alarm;
  const { quiet: _quiet, ...heard } = alarm;
  return heard;
};
const heardList = (list: Alarm[]): Alarm[] => (Array.isArray(list) ? list.map(heardAlarm) : list);
export const listAlarms = (origin: string) => userCall<{ active: Alarm[]; recent: Alarm[] }>(origin, "GET", "/api/v1/alarms")
  .then(reply => ({ ...reply, active: heardList(reply.active), recent: heardList(reply.recent) }));
export const acknowledgeAlarm = (origin: string, id: string) => userCall<Alarm>(origin, "POST", `/api/v1/alarms/${encodeURIComponent(id)}/acknowledge`);
/** Says an alarm was a false alarm (the default), or takes the mark back (`null`). Administrators and operators; the summary of a day counts it. */
export const markFalseAlarm = (origin: string, id: string, value: boolean | null = true) => userCall<Alarm>(origin, "POST", `/api/v1/alarms/${encodeURIComponent(id)}/false-alarm`, { false_alarm: value });
export const acknowledgeAllAlarms = (origin: string) => userCall<{ acknowledged: number }>(origin, "POST", "/api/v1/alarms/acknowledge");
export const deleteAlarm = (origin: string, id: string) => userCall<Alarm>(origin, "DELETE", `/api/v1/alarms/${encodeURIComponent(id)}`);
export const clearAlarmRecord = (origin: string) => userCall<{ deleted: number }>(origin, "DELETE", "/api/v1/alarms");

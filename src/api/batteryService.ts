/**
 * The battery service mode of the server (ARMOR-SERVER src/routes/battery_service.ts): the sessions in which a module of a battery group is taken away, replaced or added, the orders
 * that move them along and the book of the battery modules by serial number. Nothing is ever sent to a battery. Administrators and operators (the server decides which cases an operator may open).
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D). GPL-3.0-or-later.
 */
import type { BatteryBook, BatteryBookEntry, ServiceOrder, ServiceRequest, ServiceSession } from "./contract/armor-rest";
import { userCall } from "./transport";

export type { BatteryBook, BatteryBookEntry, ServiceOrder, ServiceRequest, ServiceSession };
/** What the node may add to the state it publishes (the fields of `solar_service_state` that the list of the server does not carry yet): shown when they are there. */
export type ServiceSessionLive = ServiceSession & {
  battery?: { serial: string; brand?: string }; position?: number; master_involved?: boolean; bridge?: boolean;
  modules_expected?: string[]; modules_seen?: Array<{ n: number; serial: string }>; voltage_delta_mv?: number; warnings?: string[]; reason?: string;
  /** Added by the server: the difference of voltage is over the limit; seconds past the time given; the node closed it (or opened it) without this server and said so afterwards. */
  voltage_over?: boolean; overdue_s?: number; reconciled?: boolean;
};
export type ServiceSettings = { max_voltage_delta_mv: number; reminder_minutes: number; reminder_on: string };
export type ServiceBoard = { enabled: boolean; settings?: ServiceSettings; sessions: ServiceSessionLive[]; orders: ServiceOrder[] };

export const readService = (origin: string) => userCall<ServiceBoard>(origin, "GET", "/api/v1/solar/service");
export const sendService = (origin: string, request: ServiceRequest) => userCall<ServiceOrder>(origin, "POST", "/api/v1/solar/service", request);
export const readBatteryBook = (origin: string) => userCall<BatteryBook>(origin, "GET", "/api/v1/solar/batteries");

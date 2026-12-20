/**
 * The battery service mode of the server (ARMOR-SERVER src/routes/battery_service.ts): the sessions in which a module of a battery group is taken away, replaced or added, the orders
 * that move them along and the book of the battery modules by serial number. Nothing is ever sent to a battery. Administrators and operators (the server decides which cases an operator may open).
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { BatteryBook, BatteryBookEntry, ServiceOrder, ServiceRequest, ServiceSession, SolarServiceList } from "./contract/armor-rest";
import { userCall } from "./transport";

export type { BatteryBook, BatteryBookEntry, ServiceOrder, ServiceRequest, ServiceSession };
/** What the node may add to the state it publishes (the fields of `solar_service_state` that the list of the server does not carry yet): shown when they are there. */
export type ServiceSessionLive = Omit<ServiceSession, "battery"> & {
  /** The module the session is about; the list of the server names it by its serial (`battery`, `brand` and `synthetic`), which is read here as one object */
  battery?: { serial: string; brand?: string; synthetic?: boolean };
  /** Added by the server: the difference of voltage is over the limit; seconds past the time given; the node closed it (or opened it) without this server and said so afterwards. */
  voltage_over?: boolean; overdue_s?: number; reconciled?: boolean;
};
export type ServiceSettings = { max_voltage_delta_mv: number; reminder_minutes: number; reminder_on: string };
export type ServiceBoard = { enabled: boolean; settings?: ServiceSettings; sessions: ServiceSessionLive[]; orders: ServiceOrder[] };

/** A session as the server lists it, with the module it is about as an object (the form the console remembers what it asked at the start in). A server that does not say it leaves it out. */
export function liveSession(session: ServiceSession | ServiceSessionLive): ServiceSessionLive {
  const { battery, ...rest } = session as ServiceSession & { battery?: unknown };
  if (typeof battery === "string") return { ...rest, battery: { serial: battery, ...(session.brand ? { brand: session.brand } : {}), ...(session.synthetic ? { synthetic: true } : {}) } };
  return { ...rest, ...(battery && typeof battery === "object" ? { battery: battery as ServiceSessionLive["battery"] } : {}) };
}

/** The list of the server, whole (settings and sessions with their links and warnings), as the console reads it. */
export function liveBoard(list: SolarServiceList | ServiceBoard): ServiceBoard {
  return { ...(list as ServiceBoard), sessions: (list.sessions ?? []).map(liveSession), orders: list.orders ?? [] };
}

export const readService = async (origin: string): Promise<ServiceBoard> => liveBoard(await userCall<SolarServiceList>(origin, "GET", "/api/v1/solar/service"));
export const sendService = (origin: string, request: ServiceRequest) => userCall<ServiceOrder>(origin, "POST", "/api/v1/solar/service", request);
export const readBatteryBook = (origin: string) => userCall<BatteryBook>(origin, "GET", "/api/v1/solar/batteries");

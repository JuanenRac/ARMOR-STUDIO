/**
 * The equipment protocols a gateway node speaks: the id every part of A.R.M.O.R. uses, the port setting that selects it on the node and its serial line (8N1 in all of them). A server
 * that hands out the shared table (catalog.protocols) is followed; this copy stands in otherwise. Whatever the protocol, the readings arrive as the same two messages, the inverter's
 * (also a solar charger's) or the battery's.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
/** How much a protocol has been proved: only "hardware" may be shown as read on real equipment. */
export type SolarProof = "hardware" | "published_capture" | "simulator";
/** The fields are the ones of the shared table (catalog.protocols of the HTTP contract). */
export type SolarProtocol = { id: string; port_kind: string; dialect: string; baud: number; message: "inverter" | "battery"; label?: string; evidence?: { level: string } };

export const SOLAR_PROTOCOLS: readonly SolarProtocol[] = [
  { id: "pi30", port_kind: "voltronic", dialect: "pi30", baud: 2400, message: "inverter", label: "PI30 (Axpert, PIP)", evidence: { level: "simulator" } },
  { id: "pi00", port_kind: "voltronic", dialect: "pi00", baud: 2400, message: "inverter", label: "PI00 / PI16 (no CRC)", evidence: { level: "simulator" } },
  { id: "pi17", port_kind: "voltronic", dialect: "pi17", baud: 2400, message: "inverter", label: "PI17 (InfiniSolar)", evidence: { level: "simulator" } },
  { id: "pi30-revo", port_kind: "voltronic", dialect: "revo", baud: 2400, message: "inverter", label: "PI30 REVO", evidence: { level: "simulator" } },
  { id: "pi18", port_kind: "voltronic", dialect: "pi18", baud: 2400, message: "inverter", label: "PI18 (InfiniSolar V)", evidence: { level: "simulator" } },
  { id: "pi41", port_kind: "voltronic", dialect: "pi41", baud: 2400, message: "inverter", label: "PI41", evidence: { level: "simulator" } },
  { id: "pi34", port_kind: "voltronic", dialect: "pi34", baud: 2400, message: "inverter", label: "PI34 (MPPT)", evidence: { level: "simulator" } },
  { id: "modbus-smg2", port_kind: "modbus", dialect: "smg2", baud: 9600, message: "inverter", label: "Modbus SMG II", evidence: { level: "simulator" } },
  { id: "modbus-srne-hybrid", port_kind: "modbus", dialect: "srne-hybrid", baud: 9600, message: "inverter", label: "Modbus SRNE hybrid", evidence: { level: "simulator" } },
  { id: "modbus-srne-mppt", port_kind: "modbus", dialect: "srne-mppt", baud: 9600, message: "inverter", label: "Modbus SRNE MPPT", evidence: { level: "simulator" } },
  { id: "modbus-srne-mppt-table", port_kind: "modbus", dialect: "srne-mppt-table", baud: 9600, message: "inverter", label: "Modbus SRNE MPPT (register table)", evidence: { level: "simulator" } },
  { id: "vedirect-mppt", port_kind: "vedirect", dialect: "mppt", baud: 19200, message: "inverter", label: "VE.Direct MPPT", evidence: { level: "simulator" } },
  { id: "vedirect-monitor", port_kind: "vedirect", dialect: "monitor", baud: 19200, message: "battery", label: "VE.Direct monitor", evidence: { level: "simulator" } },
  { id: "vedirect-inverter", port_kind: "vedirect", dialect: "inverter", baud: 19200, message: "inverter", label: "VE.Direct Phoenix inverter", evidence: { level: "simulator" } },
  { id: "vedirect-monitor-hex", port_kind: "vedirect", dialect: "monitor-hex", baud: 19200, message: "battery", label: "VE.Direct monitor (HEX)", evidence: { level: "simulator" } },
  { id: "pylontech-console", port_kind: "pylontech", dialect: "", baud: 115200, message: "battery", label: "Pylontech console", evidence: { level: "hardware" } },
  { id: "pylontech-rs485", port_kind: "pylontech", dialect: "rs485", baud: 115200, message: "battery", label: "Pylontech RS485", evidence: { level: "published_capture" } },
  { id: "pylontech-rs485-system", port_kind: "pylontech", dialect: "rs485-system", baud: 9600, message: "battery", label: "Pylontech RS485 system (US5000, Force)", evidence: { level: "simulator" } },
  { id: "growatt-bms", port_kind: "pylontech", dialect: "growatt-bms", baud: 9600, message: "battery", label: "Growatt BMS mode (Pylontech-style battery)", evidence: { level: "simulator" } },
  { id: "ant-bms", port_kind: "ant", dialect: "", baud: 19200, message: "battery", label: "ANT-BMS", evidence: { level: "published_capture" } },
  { id: "daly-uart", port_kind: "daly", dialect: "", baud: 9600, message: "battery", label: "Daly UART", evidence: { level: "simulator" } },
  { id: "jbd", port_kind: "jbd", dialect: "", baud: 9600, message: "battery", label: "JBD", evidence: { level: "simulator" } },
  { id: "jk-rs485", port_kind: "jk", dialect: "", baud: 115200, message: "battery", label: "JK RS485", evidence: { level: "simulator" } },
  { id: "modbus-growatt", port_kind: "modbus", dialect: "growatt", baud: 9600, message: "inverter", label: "Growatt", evidence: { level: "simulator" } },
  { id: "seplos-rs485", port_kind: "seplos", dialect: "", baud: 9600, message: "battery", label: "Seplos", evidence: { level: "published_capture" } },
  { id: "pace-rs485", port_kind: "pace", dialect: "", baud: 9600, message: "battery", label: "PACE", evidence: { level: "simulator" } },
  { id: "pace-modbus", port_kind: "pace", dialect: "modbus", baud: 9600, message: "battery", label: "PACE Modbus", evidence: { level: "simulator" } },
  { id: "daly-modbus", port_kind: "daly", dialect: "modbus", baud: 9600, message: "battery", label: "Daly Modbus", evidence: { level: "simulator" } },
  { id: "jk-modbus", port_kind: "jk", dialect: "modbus", baud: 115200, message: "battery", label: "JK Modbus", evidence: { level: "simulator" } },
  { id: "seplos-v3", port_kind: "seplos", dialect: "v3", baud: 19200, message: "battery", label: "Seplos V3", evidence: { level: "simulator" } },
];

/** The protocols that give readings of a kind of equipment, from the server's table when it has one. */
export function protocolsFor(kind: "inverter" | "battery", served?: readonly SolarProtocol[]): SolarProtocol[] {
  return (served && served.length > 0 ? served : SOLAR_PROTOCOLS).filter(item => item.message === kind);
}

/** A list as a person looks for it: the usual make first (Voltronic, Pylontech), the others by name, "other" and "generic" last. A new array: nothing is lost. */
export function inSelectOrder<T>(items: readonly T[], id: (item: T) => string, name: (item: T) => string): T[] {
  const rank = (item: T) => /^(voltronic|pi30$|pylontech)/.test(id(item)) ? 0 : /^(other|generic)/.test(id(item)) ? 2 : 1;
  return [...items].sort((a, b) => rank(a) - rank(b) || name(a).localeCompare(name(b), "en", { numeric: true }));
}

/** What the table says has been proved of a protocol; undefined when it says nothing (a server that does not tell) or a level this console does not know. */
export function proofOf(protocol: SolarProtocol): SolarProof | undefined {
  const level = protocol.evidence?.level;
  return level === "hardware" || level === "published_capture" || level === "simulator" ? level : undefined;
}

/** The protocol a model is likely to need: by the dialect the server names for an inverter family, by the make for a battery; undefined when nothing tells (the person chooses). */
export function likelyProtocol(kind: "inverter" | "battery", model: string, dialect: string | undefined, list: readonly SolarProtocol[]): SolarProtocol | undefined {
  if (kind === "inverter") return dialect && dialect !== "auto" ? list.find(item => item.message === "inverter" && item.dialect === dialect) : undefined;
  const port = /^pylontech/.test(model) ? "pylontech" : /^ant-bms/.test(model) ? "ant" : /^daly/.test(model) ? "daly" : /^jbd/.test(model) ? "jbd" : /^jk/.test(model) ? "jk" : undefined;
  return list.find(item => item.port_kind === port);
}

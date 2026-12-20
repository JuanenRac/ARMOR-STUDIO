/**
 * The changes a person makes to the installation of the energy accounting (battery groups, inverters and their paths), as plain functions: each one returns a new topology and leaves
 * the old one as it was. A source is in one place only: giving it to another takes it from where it was, so that nothing is ever added twice.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { EnergyTopology, EnergyTopologySource } from "./api/contract/armor-rest";

export type Group = EnergyTopology["groups"][number];
export type Machine = EnergyTopology["inverters"][number];
export type Kind = EnergyTopologySource["kind"];
export const MAGNITUDES = ["pv", "load", "battery", "grid"] as const;
export type Magnitude = (typeof MAGNITUDES)[number];

/** An id from a name that no group or inverter has yet ("Casa 1" becomes "casa-1"); "unassigned" is the server's word for nobody. */
export function freeId(name: string, taken: readonly string[], fallback: string): string {
  const base = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 28).replace(/-+$/g, "") || fallback;
  let id = base;
  for (let number = 2; id === "unassigned" || taken.includes(id); number += 1) id = `${base}-${number}`;
  return id;
}

export const addGroup = (topology: EnergyTopology, name: string): EnergyTopology =>
  ({ ...topology, groups: [...topology.groups, { id: freeId(name, topology.groups.map(item => item.id), "group"), name: name.trim().slice(0, 60), inverters: [], members: [] }] });
export const addInverter = (topology: EnergyTopology, name: string): EnergyTopology =>
  ({ ...topology, inverters: [...topology.inverters, { id: freeId(name, topology.inverters.map(item => item.id), "inverter"), name: name.trim().slice(0, 60), paths: [] }] });
export const removeGroup = (topology: EnergyTopology, id: string): EnergyTopology => ({ ...topology, groups: topology.groups.filter(item => item.id !== id) });
export const removeInverter = (topology: EnergyTopology, id: string): EnergyTopology => ({
  inverters: topology.inverters.filter(item => item.id !== id),
  groups: topology.groups.map(group => ({ ...group, inverters: group.inverters.filter(item => item !== id) })),
});

/** A path preference that names a path that is gone is dropped. */
function tidy(machine: Machine): Machine {
  const prefer = Object.fromEntries(Object.entries(machine.prefer ?? {}).filter(([, source]) => machine.paths.some(path => path.source === source)));
  const next: Machine = { ...machine };
  delete next.prefer;
  return Object.keys(prefer).length > 0 ? { ...next, prefer: prefer as Machine["prefer"] } : next;
}

/** Takes a source out of wherever it is. */
export function unassign(topology: EnergyTopology, kind: Kind, source: string): EnergyTopology {
  return kind === "battery"
    ? { ...topology, groups: topology.groups.map(group => ({ ...group, members: group.members.filter(item => item.source !== source) })) }
    : { ...topology, inverters: topology.inverters.map(machine => tidy({ ...machine, paths: machine.paths.filter(item => item.source !== source) })) };
}

/**
 * Gives a source to a group (a battery) or to an inverter (one more way it is heard). A whole battery stack and one of its modules cannot both be assigned: the one given now takes the
 * other's place. The serial number is left for the server to stamp from what it hears.
 */
export function assign(topology: EnergyTopology, kind: Kind, source: string, target: string): EnergyTopology {
  let next = unassign(topology, kind, source);
  if (kind === "inverter") return { ...next, inverters: next.inverters.map(machine => (machine.id === target ? { ...machine, paths: [...machine.paths, { source }] } : machine)) };
  const parts = source.split("/");
  const overlaps = (other: string): boolean => (parts.length === 3 ? other === `${parts[0]}/${parts[1]}` : other.startsWith(`${source}/`));
  next = { ...next, groups: next.groups.map(group => ({ ...group, members: group.members.filter(item => !overlaps(item.source)) })) };
  return { ...next, groups: next.groups.map(group => (group.id === target ? { ...group, members: [...group.members, { source }] } : group)) };
}

export const toggleInverter = (topology: EnergyTopology, group: string, inverter: string): EnergyTopology => ({
  ...topology,
  groups: topology.groups.map(item => (item.id !== group ? item : { ...item, inverters: item.inverters.includes(inverter) ? item.inverters.filter(id => id !== inverter) : [...item.inverters, inverter] })),
});

/** The path that answers for a magnitude; an empty source goes back to the principal one (the first). */
export const preferPath = (topology: EnergyTopology, inverter: string, magnitude: Magnitude, source: string): EnergyTopology => ({
  ...topology,
  inverters: topology.inverters.map(machine => (machine.id !== inverter ? machine : tidy({ ...machine, prefer: { ...machine.prefer, [magnitude]: source } as Machine["prefer"] }))),
});

/** Makes a path the principal one. */
export const makePrincipal = (topology: EnergyTopology, inverter: string, source: string): EnergyTopology => ({
  ...topology,
  inverters: topology.inverters.map(machine => (machine.id !== inverter ? machine : { ...machine, paths: [...machine.paths.filter(item => item.source === source), ...machine.paths.filter(item => item.source !== source)] })),
});

/** Where a source is in a topology: the id of its group or inverter, or an empty text. */
export function placeOf(topology: EnergyTopology, kind: Kind, source: string): string {
  const places = kind === "battery" ? topology.groups.map(item => ({ id: item.id, list: item.members })) : topology.inverters.map(item => ({ id: item.id, list: item.paths }));
  return places.find(place => place.list.some(item => item.source === source))?.id ?? "";
}

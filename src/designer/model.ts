/**
 * Site designer definitions shared by the 2D plan and the 3D viewport: the tools, their keys, the radar and camera
 * fields, and small helpers. Sites are measured in metres, x to the east and y to the north; a camera or a radar is
 * stored as a percentage of the work area so that resizing the area keeps them in place.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { Camera, Dimensions, Point, Sensor } from "../domain";

export type { Point };
export type Tool =
  | "select" | "move" | "elevate"
  | "terrain-rect" | "terrain-poly" | "building-rect" | "building-poly"
  | "door" | "window" | "garage" | "arch" | "wall-lamp"
  | "chimney" | "roof-solar" | "roof-heater" | "antenna" | "gutter" | "downpipe"
  | "pillar" | "lamp" | "mast" | "solar" | "canopy" | "entrance" | "path" | "road"
  | "tree" | "kennel" | "fence" | "fountain" | "coop" | "gate" | "sidewalk" | "pool" | "planter" | "terrace"
  | "bench" | "table" | "barbecue" | "pergola" | "shed" | "hedge" | "mailbox" | "bins" | "tank" | "ac-unit" | "electrical-box" | "car"
  | "floor" | "wall" | "fireplace" | "stairs" | "kitchen" | "bathroom" | "bed" | "wardrobe" | "sofa" | "armchair" | "dining" | "tv"
  | "mirror" | "lift" | "stair-light" | "radiator" | "washer" | "fridge" | "desk" | "plant" | "rug" | "intercom" | "intercom-monitor" | "alarm-panel" | "alarm-keypad" | "water-heater" | "hot-tank" | "solar-tank"
  | "camera" | "sensor" | "device";

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
export const snapTo = (value: number, step: number): number => step > 0 ? Math.round(value / step) * step : value;
export const round2 = (value: number): number => Number(value.toFixed(2));

/** The radar's rated detection area, from the Hi-Link HLK-LD2450 manual: 6 m, azimuth plus or minus 60 degrees. */
export const RADAR = { rangeM: 6, halfAngleDeg: 60 } as const;
/**
 * What each sensor model is rated for. LD2450: 6 m, plus or minus 60 degrees (its manual). LD2461: people moving up to 8 m, 90 degrees
 * horizontally so plus or minus 45 (its specification). These are the manufacturers' figures, not measurements of an installation.
 */
export const RADAR_MODELS = { LD2450: RADAR, LD2461: { rangeM: 8, halfAngleDeg: 45 } } as const;
export const radarView = (sensor: { kind: "LD2450" | "LD2461" }): { rangeM: number; halfAngleDeg: number } => RADAR_MODELS[sensor.kind] ?? RADAR;
/** The manual recommends mounting the radar 1.5 m to 2 m up. */
export const SENSOR_HEIGHT_M = 1.5;
/** A camera's field of view is drawn as an indication only: it depends on the lens, which the site model does not know. */
export const CAMERA_VIEW = { rangeM: 12, halfAngleDeg: 45 } as const;
/** What a camera sees: its own field of view and range when the operator set them, else the defaults. */
export const cameraView = (camera: { fov?: number; range?: number; kind?: string; pan?: number }): { rangeM: number; halfAngleDeg: number } => ({
  rangeM: camera.range ?? CAMERA_VIEW.rangeM,
  // a fixed camera covers the angle of its lens; a motorised one covers all it can turn to (the lens angle is drawn apart, see cameraLensDeg)
  halfAngleDeg: (camera.kind === "ptz" ? Math.min(CAMERA_PAN_MAX, Math.max(CAMERA_PAN_MIN, camera.pan ?? CAMERA_PAN_MAX)) : camera.fov ?? CAMERA_VIEW.halfAngleDeg * 2) / 2,
});
export const CAMERA_HEIGHT_M = 2.4;
export const CAMERA_PAN_MIN = 90, CAMERA_PAN_MAX = 360, CAMERA_TILT_SWEEP_MIN = 30, CAMERA_TILT_SWEEP_MAX = 180;
export const isMotorised = (camera: { kind?: string }): boolean => camera.kind === "ptz";
/** The optical zoom of a camera: 1 for a fixed lens, and the factor of a varifocal or motorised one. */
export const cameraZoom = (camera: { lens?: string; opticalZoom?: number }): number => (camera.lens === "varifocal" || camera.lens === "motorised" ? Math.min(60, Math.max(1, camera.opticalZoom ?? 1)) : 1);
/** The narrowest view of the lens (fully zoomed in), in degrees: the angle whose tangent is the widest one divided by the zoom. */
export const cameraTeleDeg = (camera: { fov?: number; lens?: string; opticalZoom?: number }): number => {
  const wide = (camera.fov ?? CAMERA_VIEW.halfAngleDeg * 2) * Math.PI / 360;
  return Math.round(2 * Math.atan(Math.tan(wide) / cameraZoom(camera)) * 18000 / Math.PI) / 100;
};
/** How far it sees fully zoomed in: the reach grows with the zoom (the same detail from further away), as an indication. */
export const cameraTeleRangeM = (camera: { range?: number; lens?: string; opticalZoom?: number }): number => Math.min(150, (camera.range ?? CAMERA_VIEW.rangeM) * cameraZoom(camera));
/** The angle of the lens of a camera (its whole horizontal field of view). */
export const cameraLensDeg = (camera: { fov?: number }): number => camera.fov ?? CAMERA_VIEW.halfAngleDeg * 2;
/** How far a motorised camera turns sideways in total (never less than 90, never more than 360). */
export const cameraPanDeg = (camera: { pan?: number }): number => Math.min(CAMERA_PAN_MAX, Math.max(CAMERA_PAN_MIN, camera.pan ?? CAMERA_PAN_MAX));


export type ToolMode = "2d" | "3d";
/** `views` says where the tool works; the panel of both views shows every tool and greys out the ones the other view cannot use. */
export type ToolSpec = { tool: Tool; key: string; labelKey: string; views: readonly ToolMode[] };
const BOTH: readonly ToolMode[] = ["2d", "3d"], ONLY_2D: readonly ToolMode[] = ["2d"], ONLY_3D: readonly ToolMode[] = ["3d"];

/** Every tool, in groups, the same in the 2D plan and in the 3D view. The first group is what picks and moves; the rest are the objects, each group of things that belong together
 * (the ground, a building and what is cut into it, roof and masts, light and energy, the boundary and the ways in, the garden, and what ARMOR watches with). */
export const TOOL_GROUPS: ReadonlyArray<readonly ToolSpec[]> = [
  [{ tool: "select", key: "V", labelKey: "toolSelect", views: BOTH }, { tool: "move", key: "X", labelKey: "toolMove", views: BOTH }, { tool: "elevate", key: "Z", labelKey: "toolElevate", views: ONLY_3D }],
  [{ tool: "terrain-rect", key: "T", labelKey: "toolTerrainRect", views: ONLY_2D }, { tool: "terrain-poly", key: "Y", labelKey: "toolTerrainPoly", views: ONLY_2D }, { tool: "path", key: "H", labelKey: "toolPath", views: BOTH }, { tool: "road", key: "O", labelKey: "toolRoad", views: BOTH }, { tool: "sidewalk", key: "4", labelKey: "toolSidewalk", views: BOTH }],
  [{ tool: "building-rect", key: "B", labelKey: "toolBuildingRect", views: ONLY_2D }, { tool: "building-poly", key: "G", labelKey: "toolBuildingPoly", views: ONLY_2D }, { tool: "door", key: "D", labelKey: "toolDoor", views: BOTH }, { tool: "window", key: "N", labelKey: "toolWindow", views: BOTH }, { tool: "garage", key: "5", labelKey: "toolGarage", views: BOTH }, { tool: "arch", key: "6", labelKey: "toolArch", views: BOTH }, { tool: "chimney", key: "C", labelKey: "toolChimney", views: BOTH }],
  [{ tool: "roof-solar", key: "R", labelKey: "toolRoofSolar", views: BOTH }, { tool: "roof-heater", key: "", labelKey: "toolRoofHeater", views: BOTH }, { tool: "antenna", key: "A", labelKey: "toolAntenna", views: BOTH }, { tool: "gutter", key: "-", labelKey: "toolGutter", views: BOTH }, { tool: "downpipe", key: "=", labelKey: "toolDownpipe", views: BOTH }, { tool: "mast", key: "M", labelKey: "toolMast", views: BOTH }],
  [{ tool: "lamp", key: "F", labelKey: "toolLamp", views: BOTH }, { tool: "wall-lamp", key: "W", labelKey: "toolWallLamp", views: BOTH }, { tool: "solar", key: "S", labelKey: "toolSolar", views: BOTH }],
  [{ tool: "fence", key: "J", labelKey: "toolFence", views: BOTH }, { tool: "gate", key: "3", labelKey: "toolGate", views: BOTH }, { tool: "entrance", key: "E", labelKey: "toolEntrance", views: BOTH }, { tool: "pillar", key: "P", labelKey: "toolPillar", views: BOTH }],
  [{ tool: "tree", key: "I", labelKey: "toolTree", views: BOTH }, { tool: "planter", key: "0", labelKey: "toolPlanter", views: BOTH }, { tool: "fountain", key: "1", labelKey: "toolFountain", views: BOTH }, { tool: "pool", key: "7", labelKey: "toolPool", views: BOTH }, { tool: "terrace", key: "8", labelKey: "toolTerrace", views: BOTH }, { tool: "canopy", key: "Q", labelKey: "toolCanopy", views: BOTH }, { tool: "kennel", key: "U", labelKey: "toolKennel", views: BOTH }, { tool: "coop", key: "2", labelKey: "toolCoop", views: BOTH }],
  [{ tool: "bench", key: "", labelKey: "toolBench", views: BOTH }, { tool: "table", key: "", labelKey: "toolTable", views: BOTH }, { tool: "barbecue", key: "", labelKey: "toolBarbecue", views: BOTH }, { tool: "pergola", key: "", labelKey: "toolPergola", views: BOTH }],
  [{ tool: "shed", key: "", labelKey: "toolShed", views: BOTH }, { tool: "hedge", key: "", labelKey: "toolHedge", views: BOTH }, { tool: "car", key: "", labelKey: "toolCar", views: BOTH }, { tool: "bins", key: "", labelKey: "toolBins", views: BOTH }, { tool: "mailbox", key: "", labelKey: "toolMailbox", views: BOTH }],
  [{ tool: "tank", key: "", labelKey: "toolTank", views: BOTH }, { tool: "ac-unit", key: "", labelKey: "toolAcUnit", views: BOTH }, { tool: "electrical-box", key: "", labelKey: "toolElectricalBox", views: BOTH }],
  [{ tool: "floor", key: "", labelKey: "toolI_floor", views: BOTH }, { tool: "wall", key: "", labelKey: "toolI_wall", views: BOTH }, { tool: "fireplace", key: "", labelKey: "toolI_fireplace", views: BOTH }, { tool: "stairs", key: "", labelKey: "toolI_stairs", views: BOTH }],
  [{ tool: "kitchen", key: "", labelKey: "toolI_kitchen", views: BOTH }, { tool: "bathroom", key: "", labelKey: "toolI_bathroom", views: BOTH }],
  [{ tool: "bed", key: "", labelKey: "toolI_bed", views: BOTH }, { tool: "wardrobe", key: "", labelKey: "toolI_wardrobe", views: BOTH }, { tool: "sofa", key: "", labelKey: "toolI_sofa", views: BOTH }, { tool: "armchair", key: "", labelKey: "toolI_armchair", views: BOTH }, { tool: "dining", key: "", labelKey: "toolI_dining", views: BOTH }, { tool: "tv", key: "", labelKey: "toolI_tv", views: BOTH }],
  [{ tool: "lift", key: "", labelKey: "toolI_lift", views: BOTH }, { tool: "stair-light", key: "", labelKey: "toolI_stair-light", views: BOTH }, { tool: "radiator", key: "", labelKey: "toolI_radiator", views: BOTH }],
  [{ tool: "mirror", key: "", labelKey: "toolI_mirror", views: BOTH }, { tool: "desk", key: "", labelKey: "toolI_desk", views: BOTH }, { tool: "plant", key: "", labelKey: "toolI_plant", views: BOTH }, { tool: "rug", key: "", labelKey: "toolI_rug", views: BOTH }],
  [{ tool: "washer", key: "", labelKey: "toolI_washer", views: BOTH }, { tool: "fridge", key: "", labelKey: "toolI_fridge", views: BOTH }],
  [{ tool: "water-heater", key: "", labelKey: "toolI_water-heater", views: BOTH }, { tool: "hot-tank", key: "", labelKey: "toolI_hot-tank", views: BOTH }, { tool: "solar-tank", key: "", labelKey: "toolI_solar-tank", views: BOTH }],
  [{ tool: "intercom", key: "", labelKey: "toolI_intercom", views: BOTH }, { tool: "intercom-monitor", key: "", labelKey: "toolI_intercom-monitor", views: BOTH }, { tool: "alarm-panel", key: "", labelKey: "toolI_alarm-panel", views: BOTH }, { tool: "alarm-keypad", key: "", labelKey: "toolI_alarm-keypad", views: BOTH }],
  [{ tool: "camera", key: "K", labelKey: "toolCamera", views: BOTH }, { tool: "sensor", key: "L", labelKey: "toolSensor", views: BOTH }, { tool: "device", key: "9", labelKey: "toolDevice", views: BOTH }],
];
/**
 * The branches of the system that have their own floating menu, apart from the one of the construction (the ground, buildings, roofs, light, boundary, garden). A branch is
 * the things of one system of ARMOR that are placed in the house; its tools are still part of TOOL_GROUPS (keys, 2D and 3D work, texts), only the panel they are shown in changes.
 */
export const BRANCHES: ReadonlyArray<{ id: string; titleKey: string; tools: readonly Tool[] }> = [
  { id: "interior", titleKey: "toolboxTitleInterior", tools: ["floor", "wall", "fireplace", "stairs", "kitchen", "bathroom", "bed", "wardrobe", "sofa", "armchair", "dining", "tv", "lift", "stair-light", "radiator", "water-heater", "hot-tank", "solar-tank", "mirror", "desk", "plant", "rug", "washer", "fridge"] },
  { id: "armor", titleKey: "toolboxTitleArmor", tools: ["intercom", "intercom-monitor", "alarm-panel", "alarm-keypad", "camera", "sensor", "device"] },
];
const inView = (mode: ToolMode) => TOOL_GROUPS.map(group => group.filter(spec => spec.views.includes(mode))).filter(group => group.length > 0);
/** The tools that work in the 2D plan, and in the 3D view. */
export const PLAN_TOOL_GROUPS: ReadonlyArray<readonly ToolSpec[]> = inView("2d");
export const VIEW_TOOL_GROUPS: ReadonlyArray<readonly ToolSpec[]> = inView("3d");
export const toolWorksIn = (tool: Tool, mode: ToolMode): boolean => TOOL_GROUPS.flat().some(spec => spec.tool === tool && spec.views.includes(mode));

const ALL_SPECS = TOOL_GROUPS.flat();
export const toolLabelKey = (tool: Tool): string => ALL_SPECS.find(spec => spec.tool === tool)?.labelKey ?? "toolSelect";
export const toolKeyOf = (tool: Tool): string => ALL_SPECS.find(spec => spec.tool === tool)?.key ?? "";
/** The tool bound to a key in a view (the 3D view has fewer). */
export const toolForKey = (key: string, mode: ToolMode): Tool | undefined =>
  TOOL_GROUPS.flat().find(spec => spec.key !== "" && spec.key === key.toUpperCase() && spec.views.includes(mode))?.tool;

/** A camera or radar (percent of the work area) as a point in metres. */
export const toMetres = (item: { x: number; y: number }, dimensions: Dimensions): Point => ({ x: item.x / 100 * dimensions.width, y: (1 - item.y / 100) * dimensions.depth });
/** A point in metres as the percentages a camera or radar stores. */
export const toPercent = (point: Point, dimensions: Dimensions): { x: number; y: number } => ({
  x: Math.round(clamp(point.x / dimensions.width * 100, 0, 100) * 100) / 100, y: Math.round(clamp((1 - point.y / dimensions.depth) * 100, 0, 100) * 100) / 100,
});

/**
 * Where a camera or radar faces, in degrees anticlockwise from east. Unless the operator has set it, it looks
 * from its position toward the middle of the work area.
 */
export function headingOf(item: Pick<Camera | Sensor, "x" | "y"> & { heading?: number }, dimensions: Dimensions): number {
  if (item.heading !== undefined && Number.isFinite(item.heading)) return ((item.heading % 360) + 360) % 360;
  const at = toMetres(item, dimensions), dx = dimensions.width / 2 - at.x, dy = dimensions.depth / 2 - at.y;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return 90;
  return ((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360;
}

/** Points along an arc from `from` to `to` degrees (anticlockwise from east) around a centre. */
export function arcPoints(centre: Point, radius: number, from: number, to: number, steps = 24): Point[] {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = (from + (to - from) * index / steps) * Math.PI / 180;
    return { x: centre.x + Math.cos(angle) * radius, y: centre.y + Math.sin(angle) * radius };
  });
}
/** The corners of a detection sector: the apex, then the arc. */
export const sectorPoints = (apex: Point, heading: number, halfAngleDeg: number, rangeM: number): Point[] => [apex, ...arcPoints(apex, rangeM, heading - halfAngleDeg, heading + halfAngleDeg)];

/** Whether a point lies inside a sector. */
export function inSector(point: Point, apex: Point, heading: number, halfAngleDeg: number, rangeM: number): boolean {
  const dx = point.x - apex.x, dy = point.y - apex.y;
  if (Math.hypot(dx, dy) > rangeM) return false;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  return Math.abs(((angle - heading + 540) % 360) - 180) <= halfAngleDeg;
}

/**
 * A radar target, reported in the radar's own frame (millimetres: `x` sideways, `y` ahead), as a point on the site.
 * The manual gives no orientation for the axes beyond its worked example, so which side positive `x` lies on is an
 * assumption (to the right of the way the radar faces, unless `mirror` is set) and is marked as unverified where shown.
 */
export function targetToSite(apex: Point, headingDeg: number, target: { x_mm: number; y_mm: number }, mirror = false): Point {
  const forward = target.y_mm / 1000, sideways = (mirror ? -1 : 1) * target.x_mm / 1000, h = headingDeg * Math.PI / 180;
  return { x: apex.x + Math.cos(h) * forward + Math.sin(h) * sideways, y: apex.y + Math.sin(h) * forward - Math.cos(h) * sideways };
}

/** A pleasant scale-bar length (1, 2, 5, 10, 20, 50 ... metres) for a view where one metre is `pixelsPerMetre` wide. */
export function niceScaleLength(pixelsPerMetre: number, targetPixels = 110): number {
  const raw = targetPixels / Math.max(pixelsPerMetre, 1e-6), magnitude = 10 ** Math.floor(Math.log10(raw)), normalized = raw / magnitude;
  return (normalized < 1.5 ? 1 : normalized < 3.5 ? 2 : normalized < 7.5 ? 5 : 10) * magnitude;
}

/** Keep a floating panel fully inside its container, whatever the container's size has become. */
export function clampPanel(position: Point, panel: { width: number; height: number }, container: { width: number; height: number }, margin = 8): Point {
  return { x: clamp(position.x, margin, Math.max(margin, container.width - panel.width - margin)), y: clamp(position.y, margin, Math.max(margin, container.height - panel.height - margin)) };
}

/** The zoom and offset (in pixels) that fit a rectangle of the site, with a margin, in a viewport. */
export function fitTransform(box: { minX: number; minY: number; maxX: number; maxY: number }, viewport: { width: number; height: number }, margin = 64): { scale: number; x: number; y: number } {
  const width = Math.max(1, box.maxX - box.minX), depth = Math.max(1, box.maxY - box.minY);
  const scale = Math.max(1, Math.min((viewport.width - margin * 2) / width, (viewport.height - margin * 2) / depth));
  // The plan is drawn with y up: a point (x, y) lands at (offset.x + x * scale, offset.y - y * scale).
  return { scale, x: (viewport.width - width * scale) / 2 - box.minX * scale, y: (viewport.height - depth * scale) / 2 + box.maxY * scale };
}

/** A metre distance as text: "3.25 m", or "45 cm" below a metre. */
export const formatMetres = (value: number): string => value < 1 ? `${Math.round(value * 100)} cm` : `${round2(value)} m`;

/** What is selected in the designer. A terrain or building may also have one of its corners selected. */
export type Selection =
  | { kind: "none" }
  | { kind: "terrain"; vertex?: number }
  | { kind: "building"; id: string; vertex?: number }
  | { kind: "opening" | "roofItem" | "wallLamp" | "feature" | "camera" | "sensor" | "device"; id: string };
export const NO_SELECTION: Selection = { kind: "none" };
export const sameSelection = (a: Selection, b: Selection): boolean => a.kind === b.kind && ("id" in a ? "id" in b && a.id === b.id : true);

// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from "vitest";
import { INITIAL_BUILDINGS, INITIAL_CAMERAS, INITIAL_SENSORS } from "../domain";
import { edgeOf } from "./geometry";
import { cameraLensDeg, cameraPanDeg, isMotorised, NO_SELECTION } from "./model";
import { addOpening, addRoofItem, addStrip, addWallLamp, insertVertex, nextId, placeDevice, turnSelected, type SiteModel } from "./ops";

// A closed model with one rectangular house of 10 m by 8 m and one floor, and nothing else.
const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }];
const bare = (): SiteModel => ({
  terrain: { points: [{ x: -5, y: -5 }, { x: 15, y: -5 }, { x: 15, y: 13 }, { x: -5, y: 13 }] } as SiteModel["terrain"],
  buildings: [{ ...structuredClone(INITIAL_BUILDINGS[0]), id: "building-01", points: structuredClone(square), floors: [2.8] }],
  openings: [], roofItems: [], wallLamps: [], features: [], cameras: structuredClone(INITIAL_CAMERAS), sensors: structuredClone(INITIAL_SENSORS), placements: [],
});

describe("ids", () => {
  it("takes the first free number and fills a gap", () => {
    expect(nextId("door", [])).toBe("door-01");
    expect(nextId("door", ["door-01", "door-02"])).toBe("door-03");
    expect(nextId("door", ["door-01", "door-03"])).toBe("door-02");
    expect(nextId("door", ["window-01"])).toBe("door-01");
  });
});

describe("strips", () => {
  it("lays a fence along the gap between two points", () => {
    const made = addStrip(bare(), "fence", { x: 0, y: 0 }, { x: 3, y: 4 });
    expect(made).not.toBeNull();
    const fence = made!.model.features[0];
    expect(made!.id).toBe("fence-01");
    expect(fence).toMatchObject({ kind: "fence", x: 1.5, y: 2, z: 0, width: 5, rotation: 53.13 });
  });
  it("gives a sidewalk its own size and a second strip the next id", () => {
    const first = addStrip(bare(), "sidewalk", { x: 0, y: 0 }, { x: 6, y: 0 })!;
    const second = addStrip(first.model, "sidewalk", { x: 0, y: 2 }, { x: 6, y: 2 })!;
    expect(first.model.features[0]).toMatchObject({ kind: "sidewalk", width: 6, depth: 1.2, height: 0.08, rotation: 0, style: "concrete" });
    expect(second.id).toBe("sidewalk-02");
    expect(second.model.features).toHaveLength(2);
  });
  it("refuses a strip shorter than thirty centimetres, and keeps one of exactly that", () => {
    expect(addStrip(bare(), "fence", { x: 1, y: 1 }, { x: 1.29, y: 1 })).toBeNull();
    expect(addStrip(bare(), "fence", { x: 1, y: 1 }, { x: 1, y: 1 })).toBeNull();
    expect(addStrip(bare(), "fence", { x: 0, y: 0 }, { x: 0.3, y: 0 })).not.toBeNull();
  });
  it("never builds a strip from a point that is not a number", () => {
    const model = bare();
    expect(addStrip(model, "fence", { x: Number.NaN, y: 0 }, { x: 5, y: 0 })).toBeNull();
    expect(addStrip(model, "fence", { x: 0, y: 0 }, { x: 5, y: Number.NaN })).toBeNull();
    expect(addStrip(model, "sidewalk", { x: 0, y: 0 }, { x: Number.POSITIVE_INFINITY, y: 0 })).toBeNull();
    expect(addStrip(model, "sidewalk", { x: Number.NEGATIVE_INFINITY, y: 0 }, { x: 0, y: 0 })).toBeNull();
  });
  it("does not touch the model it was given", () => {
    const model = bare();
    addStrip(model, "fence", { x: 0, y: 0 }, { x: 5, y: 0 });
    expect(model.features).toEqual([]);
  });
});

describe("placing a device", () => {
  it("adds it rounded to the centimetre, facing the front", () => {
    const placed = placeDevice(bare(), "dev-1", { x: 1.234, y: 2.345 }, 1.005);
    expect(placed.placements).toEqual([{ device_id: "dev-1", x: 1.23, y: 2.35, z: 1, rotation: 0 }]);
  });
  it("moves a device that is already there and keeps its turn and the others", () => {
    let model = placeDevice(bare(), "dev-1", { x: 1, y: 1 }, 1);
    model = placeDevice(model, "dev-2", { x: 5, y: 5 }, 2);
    model = { ...model, placements: model.placements.map(item => item.device_id === "dev-1" ? { ...item, rotation: 90, pitch: 10 } : item) };
    const moved = placeDevice(model, "dev-1", { x: 3, y: 4 }, 0.5);
    expect(moved.placements).toHaveLength(2);
    expect(moved.placements[0]).toEqual({ device_id: "dev-1", x: 3, y: 4, z: 0.5, rotation: 90, pitch: 10 });
    expect(moved.placements[1]).toEqual(model.placements[1]);
    expect(model.placements[0]).toMatchObject({ x: 1, y: 1, z: 1 });
  });
});

describe("doors, windows and lamps on a wall", () => {
  it("refuses a wall, a floor or a building that is not there", () => {
    const model = bare();
    expect(addOpening(model, "building-99", 0, 0, "door")).toBeNull();
    expect(addOpening(model, "building-01", -1, 0, "door")).toBeNull();
    expect(addOpening(model, "building-01", 4, 0, "door")).toBeNull();
    expect(addOpening(model, "building-01", 0, -1, "door")).toBeNull();
    expect(addOpening(model, "building-01", 0, 1, "door")).toBeNull();
    expect(addWallLamp(model, "building-99", 0, 1)).toBeNull();
    expect(addWallLamp(model, "building-01", -1, 1)).toBeNull();
    expect(addWallLamp(model, "building-01", 4, 1)).toBeNull();
  });
  it("keeps an opening inside its wall wherever it is asked for", () => {
    const length = edgeOf(square, 0).length;
    for (const along of [-50, 0, length / 2, length, 500]) {
      const made = addOpening(bare(), "building-01", 0, 0, "window", along)!;
      const opening = made.model.openings[0];
      expect(opening.offset).toBeGreaterThanOrEqual(0.1);
      expect(opening.offset + opening.width).toBeLessThanOrEqual(length - 0.1 + 0.011);
    }
  });
  it("makes a door narrower on a wall that is too short for it", () => {
    const model = bare();
    model.buildings[0].points = [{ x: 0, y: 0 }, { x: 0.6, y: 0 }, { x: 0.6, y: 8 }, { x: 0, y: 8 }];
    const opening = addOpening(model, "building-01", 0, 0, "door")!.model.openings[0];
    expect(opening.width).toBeLessThan(0.9);
    expect(opening.width).toBeGreaterThanOrEqual(0.3);
  });
  it("keeps a wall lamp on its wall", () => {
    const length = edgeOf(square, 1).length;
    expect(addWallLamp(bare(), "building-01", 1, -3)!.model.wallLamps[0].offset).toBe(0);
    expect(addWallLamp(bare(), "building-01", 1, 99)!.model.wallLamps[0].offset).toBe(length);
    expect(addWallLamp(bare(), "building-01", 1, 2, 1.1)!.model.wallLamps[0].z).toBe(1.1);
  });
});

describe("roof items", () => {
  it("is put nowhere when the point is outside the footprint or the building is unknown", () => {
    expect(addRoofItem(bare(), "building-01", "chimney", 11, 4)).toBeNull();
    expect(addRoofItem(bare(), "building-01", "chimney", -0.5, 4)).toBeNull();
    expect(addRoofItem(bare(), "building-99", "chimney", 5, 4)).toBeNull();
  });
  it("is put where it was asked for, inside", () => {
    const made = addRoofItem(bare(), "building-01", "chimney", 5.554, 4)!;
    expect(made.id).toBe("chimney-01");
    expect(made.model.roofItems[0]).toMatchObject({ kind: "chimney", x: 5.55, y: 4, rotation: 0 });
  });
  it("sets a gutter against an edge of the roof, never further along it than the edge is long", () => {
    const length = edgeOf(square, 0).length;
    const gutter = addRoofItem(bare(), "building-01", "gutter", 5, 0.2)!.model.roofItems[0];
    expect(gutter.width).toBeLessThanOrEqual(length);
    expect(Number.isFinite(gutter.x)).toBe(true);
    expect(Number.isFinite(gutter.y)).toBe(true);
    expect(gutter.rotation).toBe(0);
  });
});

describe("turning what is selected", () => {
  it("keeps the tilt of a camera or a sensor between straight down and straight up", () => {
    const model = bare();
    const up = turnSelected(model, { kind: "camera", id: "cam-01" }, "pitch", -500);
    expect(up.cameras.find(item => item.id === "cam-01")!.tilt).toBe(90);
    const down = turnSelected(model, { kind: "camera", id: "cam-01" }, "pitch", 500);
    expect(down.cameras.find(item => item.id === "cam-01")!.tilt).toBe(-90);
    const sensor = turnSelected(model, { kind: "sensor", id: "sensor-01" }, "pitch", 500);
    expect(sensor.sensors.find(item => item.id === "sensor-01")!.tilt).toBe(-90);
  });
  it("keeps a heading between 0 and 360 for a negative turn too", () => {
    const model = bare();
    expect(turnSelected(model, { kind: "camera", id: "cam-01" }, "yaw", -30).cameras.find(item => item.id === "cam-01")!.heading).toBe(330);
    expect(turnSelected(model, { kind: "sensor", id: "sensor-01" }, "yaw", 725).sensors.find(item => item.id === "sensor-01")!.heading).toBe(5);
  });
  it("changes nothing for an axis a thing cannot turn about, or when nothing is selected", () => {
    const model = bare();
    expect(turnSelected(model, { kind: "camera", id: "cam-01" }, "roll", 10)).toBe(model);
    expect(turnSelected(model, { kind: "sensor", id: "sensor-01" }, "roll", 10)).toBe(model);
    expect(turnSelected(model, NO_SELECTION, "yaw", 10)).toBe(model);
    expect(turnSelected(model, { kind: "building", id: "building-01" }, "pitch", 10)).toBe(model);
  });
  it("leaves the other cameras alone and an unknown id is no change", () => {
    const model = bare();
    const turned = turnSelected(model, { kind: "camera", id: "cam-99" }, "yaw", 10);
    expect(turned.cameras).toEqual(model.cameras);
  });
});

describe("outline corners", () => {
  it("adds a corner after the last one when the side is the closing side", () => {
    const made = insertVertex(square, 3);
    expect(made.index).toBe(4);
    expect(made.points).toHaveLength(5);
    expect(made.points[4]).toEqual({ x: 0, y: 4 });
  });
  it("adds a corner where it was asked for on a side, rounded, and does not change the original", () => {
    const made = insertVertex(square, 0, { x: 3.333, y: 0 });
    expect(made.points[1]).toEqual({ x: 3.33, y: 0 });
    expect(square).toHaveLength(4);
  });
});

describe("camera lens and turn", () => {
  it("falls back to a quarter turn for the lens and a whole turn for the pan", () => {
    expect(cameraLensDeg({})).toBe(90);
    expect(cameraLensDeg({ fov: 120 })).toBe(120);
    expect(cameraPanDeg({})).toBe(360);
  });
  it("keeps the pan between 90 and 360 degrees", () => {
    expect(cameraPanDeg({ pan: 10 })).toBe(90);
    expect(cameraPanDeg({ pan: 90 })).toBe(90);
    expect(cameraPanDeg({ pan: 200 })).toBe(200);
    expect(cameraPanDeg({ pan: 1000 })).toBe(360);
    expect(cameraPanDeg({ pan: -5 })).toBe(90);
  });
  it("only a motorised camera is a motorised one", () => {
    expect(isMotorised({ kind: "ptz" })).toBe(true);
    expect(isMotorised({ kind: "fixed" })).toBe(false);
    expect(isMotorised({})).toBe(false);
  });
});

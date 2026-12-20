// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// The cells are judged and drawn by the limits of the node's port, and what the node adds to a message is written out.
import { describe, expect, it } from "vitest";

import { cellFault } from "./solarFaults";
import { cellFill, makerText, phaseText } from "./solarModel";
import { text } from "./i18n";

const LTO = { low_alarm_v: 1.8, low_warn_v: 2.0, high_warn_v: 2.7, high_alarm_v: 2.8 };

describe("the limits of a battery port", () => {
  it("judges a lithium titanate cell by its own limits, not by those of LFP", () => {
    expect(cellFault(2.3, true, LTO)).toBeNull();
    expect(cellFault(2.85, false, LTO)).toBe("cell_over");
    expect(cellFault(1.7, false, LTO)).toBe("cell_under");
    expect(cellFault(2.3, true)).toBe("cell_under");   // without them, as before
  });

  it("draws the bar between the two alarm voltages", () => {
    expect(cellFill(1.8, LTO)).toBe(0);
    expect(cellFill(2.8, LTO)).toBe(1);
    expect(cellFill(2.3, LTO)).toBeCloseTo(0.5);
    expect(cellFill(3.65)).toBe(1);
  });
});

describe("what else a node says", () => {
  it("says when the maker was written on the node", () => {
    const item = { manufacturer: "Turbo Energy", manufacturer_source: "configured" as const };
    expect(makerText(item, "deduced", "set on the node")).toBe("Turbo Energy (set on the node)");
    expect(makerText(item, "deduced")).toBe("Turbo Energy");
  });

  it("writes only what a phase told", () => {
    expect(phaseText({ n: 2, voltage_v: 231, current_a: 2.1, va: 480 })).toBe("231.0 V · 2.1 A · 480 VA");
    expect(phaseText({ n: 3 })).toBe("--");
  });

  it("has the words for the direction of the grid", () => {
    for (const key of ["solx_grid_import", "solx_grid_export", "solx_grid_idle", "solx_chemistry", "solx_configured"]) expect(text("en", key)).not.toBe(key);
  });
});

// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");

describe("the designers that are not cards are reached only from the side menu", () => {
  it("the overview has no shortcut to the site designer", () => {
    const overview = read("./views/OverviewView.tsx");
    expect(overview).not.toContain('setView("siteDesigner")');
    expect(overview).not.toContain("qaDesigner");
  });

  it("the camera view has no button that edits the installation", () => {
    const cameras = read("./views/monitoring.tsx");
    expect(cameras).not.toContain('setView("siteDesigner")');
    expect(cameras).not.toContain("editInstallation");
  });
});

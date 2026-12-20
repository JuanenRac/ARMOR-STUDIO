// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// The bars of the cells of a module mark the ones the BMS is balancing, and only when the battery says which.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CellBars } from "./solarGraphics";

const t = (key: string): string => key;
const cells = [3.33, 3.34, 3.33, 3.35];

describe("CellBars and the balancing", () => {
  it("marks the cells that are being balanced", () => {
    const html = renderToStaticMarkup(<CellBars cells={cells} t={t} balancing={new Set([1, 3])} />);
    expect(html.match(/sl-cell [^"]*balancing/g)?.length).toBe(2);
    expect(html).toContain("solarCellBalancing");
  });
  it("marks none when the list is empty or the battery does not say", () => {
    expect(renderToStaticMarkup(<CellBars cells={cells} t={t} balancing={new Set()} />)).not.toContain("balancing");
    expect(renderToStaticMarkup(<CellBars cells={cells} t={t} />)).not.toContain("balancing");
  });
});

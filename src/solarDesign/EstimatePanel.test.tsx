// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { locales, text } from "../i18n";
import { mount, pokeAll } from "../testLive";
import { EstimatePanel } from "./EstimatePanel";
import { EMPTY_DESIGN, type Design } from "./model";
import { addElement, setProp } from "./ops";
import { examplePreset } from "./presets";
import { ASSUMPTION_KEYS } from "./simulate";

afterEach(() => { document.body.innerHTML = ""; });
const t = (key: string) => text("en", key);

describe("the Estimate tab of the Solar Designer", () => {
  it("is worded in the eight languages, says it is an estimate and shows every assumption", () => {
    for (const language of locales) {
      const html = renderToStaticMarkup(createElement(EstimatePanel, { t: (key: string) => text(language, key), design: examplePreset(key => text(language, key)), commit: () => undefined, pick: () => undefined }));
      expect(html, language).not.toMatch(/\bsol(es|d)_[A-Za-z0-9_]+\b/);
      for (const key of ASSUMPTION_KEYS) expect(html, `${language} ${key}`).toContain(`name="${key}"`);
    }
    const english = renderToStaticMarkup(createElement(EstimatePanel, { t, design: EMPTY_DESIGN, commit: () => undefined, pick: () => undefined }));
    expect(english).toContain("It is not a measurement");
    expect(english).toContain('data-finding="no_load"');
    expect(english).toContain("Add loads to the drawing");
  });

  it("changes the assumptions and the loads, and gives the assumptions back", async () => {
    let design: Design = addElement(addElement(EMPTY_DESIGN, "load-ac", 0, 0)!.design, "battery-rack", 200, 0)!.design;
    design = setProp(design, "battery-rack-01", "capacity_ah", 100);
    const seen: { design: Design; picked: string[] } = { design, picked: [] };
    function Harness() {
      const [current, set] = useState(design);
      return createElement(EstimatePanel, { t, design: current, commit: (next: Design) => { seen.design = next; set(next); }, pick: (id: string) => seen.picked.push(id) });
    }
    const view = await mount(createElement(Harness));
    const type = async (name: string, value: string) => {
      const input = view.host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
    };
    await type("load-ac-01:power_w", "100");
    await type("load-ac-01:hours_day", "10");
    expect(seen.design.elements[0].props).toMatchObject({ power_w: 100, hours_day: 10 });
    expect(view.host.textContent).toContain("1000 Wh per day");
    await type("dod_lifepo4", "50");
    expect(seen.design.assumptions).toEqual({ dod_lifepo4: 50 });
    expect(view.host.querySelector('[data-block="bank"]')!.textContent).toContain("2.40 kWh");
    await view.click(view.host.querySelector('[data-action="reset-assumptions"]'));
    expect(seen.design.assumptions).toBeUndefined();
    await view.click(view.host.querySelector('[data-block="bank"] .sd-item'));
    expect(seen.picked).toEqual(["battery-rack-01"]);
    expect(await pokeAll(view.host)).toBeGreaterThan(10);
    await view.unmount();
  });
});

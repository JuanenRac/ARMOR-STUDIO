// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from "vitest";
import { LANGUAGES } from "./domain";
import { locales, requiredUiKeys, text } from "./i18n";

describe("Studio internationalisation", () => {
  it("has a complete catalogue for all eight supported languages", () => {
    expect(locales).toHaveLength(8);
    for (const locale of locales) {
      for (const key of requiredUiKeys) expect(text(locale, key).trim()).not.toHaveLength(0);
    }
    expect(text("es", "cameras")).toBe("Cámaras");
    expect(text("ja", "configuration")).toBe("設定");
  }, 30_000);   // the first test of the file pays for loading every catalogue: a slow computer needs more than five seconds

  it("offers exactly the languages the catalogue provides", () => {
    expect(LANGUAGES.map(language => language.code).sort()).toEqual([...locales].sort());
  });

  it("never falls back to a technical key: a translation equal to its key must be the English word itself", () => {
    for (const locale of locales.filter(item => item !== "en")) {
      for (const key of requiredUiKeys) {
        if (text(locale, key) === key) expect(text("en", key), `${locale}:${key}`).toBe(key);
      }
    }
  });
});

describe("Studio help", () => {
  it("explains every menu in all eight languages", async () => {
    const { HELP_SECTIONS } = await import("./helpText");
    const { NAV } = await import("./domain");
    for (const [view] of NAV) expect(HELP_SECTIONS.some(section => section.id === view), view).toBe(true);
    for (const section of HELP_SECTIONS) {
      expect(section.title).toHaveLength(7);
      expect(section.body).toHaveLength(7);
      for (const body of section.body) expect(body.length, section.id).toBeGreaterThan(150);
    }
    for (const locale of locales) expect(text(locale, "help_b_start").length).toBeGreaterThan(150);
  });
});

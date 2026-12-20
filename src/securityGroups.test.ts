// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { describe, expect, it } from "vitest";
import { SECURITY_OPTIONS } from "./SecurityPanel";
import { countSection, isLowering, isOn, isRelaxed, matchesSearch, PROFILE_SETTINGS, PROFILES, profileChanges, SECURITY_TOPICS, summarize, topicOf, TOPIC_OPTIONS } from "./securityGroups";
import { locales, requiredUiKeys, text } from "./i18n";

const byId = (id: string) => SECURITY_OPTIONS.find(option => option.id === id)!;

describe("the topics of the security options", () => {
  it("place every option of the screen in exactly one topic and name no option that does not exist", () => {
    const placed = SECURITY_TOPICS.flatMap(topic => TOPIC_OPTIONS[topic]);
    expect(new Set(placed).size, "an id is placed twice").toBe(placed.length);
    const ids = SECURITY_OPTIONS.map(option => option.id);
    expect(ids.filter(id => topicOf(id) === undefined), "options nobody placed").toEqual([]);
    expect(placed.filter(id => !ids.includes(id)), "ids that are not an option").toEqual([]);
  });

  it("keeps the Advanced topic last and gives every topic a name in the eight languages", () => {
    expect(SECURITY_TOPICS[SECURITY_TOPICS.length - 1]).toBe("advanced");
    for (const locale of locales) for (const topic of SECURITY_TOPICS) expect(text(locale, `sec_org_topic_${topic}`).length, `${locale} ${topic}`).toBeGreaterThan(1);
  });

  it("keeps the two labels of the owner as they are", () => {
    expect(text("es", "sec_opt_firmwarestore")).toBe("Almacén de paquetes de firmware en el servidor");
    expect(text("es", "sec_opt_panelfirmware")).toBe("Actualización de la pantalla solar desde el servidor");
    expect(topicOf("firmwarestore")).toBe("updates");
    expect(topicOf("panelfirmware")).toBe("updates");
  });
});

describe("the counts and the traffic light", () => {
  it("counts a switch that is true and a choice that is not one of the ways of saying off", () => {
    expect(isOn(byId("backup"), true)).toBe(true);
    expect(isOn(byId("backup"), false)).toBe(false);
    expect(isOn(byId("backup"), undefined)).toBe(false);
    expect(isOn(byId("pin"), "always")).toBe(true);
    expect(isOn(byId("pin"), "never")).toBe(false);
    expect(isOn(byId("voice"), "off")).toBe(false);
    expect(countSection([byId("backup"), byId("appupdates"), byId("cm5update")], { "admin.backup": true, "admin.app_updates": false, "admin.cm5_update": true })).toEqual({ total: 3, on: 2 });
  });

  it("marks as lowering only the least safe value of an option that warns", () => {
    expect(isRelaxed(byId("backup"), true)).toBe(true);
    expect(isRelaxed(byId("backup"), false)).toBe(false);
    expect(isRelaxed(byId("rtsp"), false)).toBe(true);
    expect(isRelaxed(byId("modes"), true)).toBe(false);   // a calm option never warns
    expect(isRelaxed(byId("backup"), undefined)).toBe(false);
    expect(isLowering([true, false], true, false)).toBe(true);
  });

  it("is green when nothing moved, yellow when something differs but nothing lowers the security and red when a lowering option was moved", () => {
    const options = [byId("backup"), byId("modes"), byId("rtsp")];
    const defaults = { "admin.backup": false, "alarm.arming_modes": false, "media.rtsp_proxy": true };
    expect(summarize(options, { ...defaults }, defaults)).toEqual({ level: "safe", total: 3, on: 1, changed: 0, relaxed: 0 });
    expect(summarize(options, { ...defaults, "alarm.arming_modes": true }, defaults)).toMatchObject({ level: "changed", changed: 1, relaxed: 0, on: 2 });
    expect(summarize(options, { ...defaults, "media.rtsp_proxy": false }, defaults)).toMatchObject({ level: "relaxed", changed: 1, relaxed: 1 });
    // an option that lowers the security by default does not turn the light red by itself
    expect(summarize([byId("camhosts")], { "cameras.allow_public_hosts": true }, { "cameras.allow_public_hosts": true }).level).toBe("safe");
    // without the defaults of the server only the lowering ones can be told
    expect(summarize(options, { ...defaults, "alarm.arming_modes": true }, undefined).level).toBe("safe");
    expect(summarize(options, { ...defaults, "admin.backup": true }, undefined).level).toBe("relaxed");
  });
});

describe("the search", () => {
  it("looks for every word, ignores capitals and accents and matches everything when empty", () => {
    expect(matchesSearch("", "anything")).toBe(true);
    expect(matchesSearch("  ", "anything")).toBe(true);
    expect(matchesSearch("almacen firmware", "Almacén de paquetes de firmware")).toBe(true);
    expect(matchesSearch("FIRMWARE pantalla", "Almacén de paquetes de firmware")).toBe(false);
    expect(matchesSearch("cam", "Cámaras", "other")).toBe(true);
  });
});

describe("the quick profiles", () => {
  const options = SECURITY_OPTIONS;
  const settings = (value: boolean) => Object.fromEntries(Object.values(PROFILE_SETTINGS).flatMap(map => Object.keys(map)).map(key => [key, value]));

  it("only touch options of the lists they name, and every key of those lists is an option of the screen", () => {
    expect(PROFILES).toEqual(["safe", "bench", "maintenance"]);
    const keys = SECURITY_OPTIONS.map(option => option.key as string);
    for (const map of Object.values(PROFILE_SETTINGS)) for (const key of Object.keys(map)) expect(keys, key).toContain(key);
  });

  it("show what the working profiles would change, skipping what is already so and what the environment fixes", () => {
    const now = settings(false);
    const bench = profileChanges("bench", options, now, undefined, [])!;
    expect(bench.map(change => change.key).sort()).toEqual(Object.keys(PROFILE_SETTINGS.bench).sort());
    expect(bench.every(change => change.from === false && change.to === true && change.lowers)).toBe(true);
    expect(profileChanges("bench", options, { ...now, "admin.firmware_store": true }, undefined, ["panel.firmware"])!.map(change => change.key)).not.toContain("admin.firmware_store");
    expect(profileChanges("bench", options, { ...now, "admin.firmware_store": true }, undefined, ["panel.firmware"])!.map(change => change.key)).not.toContain("panel.firmware");
    expect(profileChanges("maintenance", options, now, undefined, [])!).toHaveLength(Object.keys(PROFILE_SETTINGS.maintenance).length);
    expect(profileChanges("maintenance", options, settings(true), undefined, [])).toEqual([]);
    expect(profileChanges("bench", options, {}, undefined, [])).toEqual([]);   // an option the server does not announce is not offered
  });

  it("send the safe profile back to the defaults of the server, and cannot be offered without them", () => {
    expect(profileChanges("safe", options, { "admin.backup": true }, undefined, [])).toBeUndefined();
    const changes = profileChanges("safe", options, { "admin.backup": true, "media.rtsp_proxy": false, "alarm.arming_modes": true }, { "admin.backup": false, "media.rtsp_proxy": true, "alarm.arming_modes": false }, [])!;
    expect(changes.map(change => [change.key, change.to, change.lowers])).toEqual(expect.arrayContaining([["admin.backup", false, false], ["media.rtsp_proxy", true, false], ["alarm.arming_modes", false, false]]));
    expect(changes).toHaveLength(3);
  });
});

describe("the words of the arranged list", () => {
  it("are in the eight languages with the same placeholders in each", () => {
    const keys = requiredUiKeys.filter(key => key.startsWith("sec_org_"));
    expect(keys.length).toBeGreaterThan(35);
    const holes = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort().join(",");
    for (const key of keys) for (const locale of locales) {
      const words = text(locale, key);
      expect(words.trim().length, `${locale} ${key}`).toBeGreaterThan(1);
      expect(holes(words), `${locale} ${key} placeholders`).toBe(holes(text("en", key)));
    }
    expect(text("pt", "sec_org_profile_bench")).toBe("Bancada de testes");
  });
});

// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError } from "./api/transport";
import { errorText } from "./apiErrorText";
import { CameraSettings, type StudioCamera } from "./CameraSettings";
import { cameraIsConfigured, type Camera } from "./domain";
import { locales, text } from "./i18n";
import { axisStart, linePath } from "./networkModel";

describe("what the server now refuses to some people, said in their words", () => {
  it("tells a camera whose address changed to be given its password again, in every language", () => {
    const said = new Set<string>();
    for (const language of locales) {
      const t = (key: string) => text(language, key);
      const own = errorText(t, new ApiError(422, "password_required"), "srv_err_");
      const shared = errorText(t, new ApiError(422, "password_required"), "no_such_screen_err_");
      expect(own, language).not.toMatch(/^(srv_err_|api_code_|no_such_screen_err_)/);
      expect(shared, language).not.toMatch(/^(srv_err_|api_code_|no_such_screen_err_)/);
      said.add(own);
    }
    expect(said.size).toBe(locales.length);
  });

  it("tells who may make a camera or a device with a command channel, and that a command URL cannot be the server itself", () => {
    for (const language of locales) {
      const t = (key: string) => text(language, key);
      for (const [prefix, code] of [["srv_err_", "admin_required"], ["srv_err_", "camera_host_not_private"], ["deviceErr_", "admin_required"], ["deviceErr_", "local_command_url"]] as const) {
        const line = errorText(t, new ApiError(403, code), prefix);
        expect(line, `${language}:${prefix}${code}`).not.toMatch(/^(srv_err_|deviceErr_|api_code_)/);
        expect(line, `${language}:${prefix}${code}`).not.toBe(errorText(t, new ApiError(403, "unheard_of"), prefix));
      }
    }
  });
});

describe("the camera form for somebody who is not an administrator", () => {
  const camera = (patch: Partial<StudioCamera> = {}): StudioCamera => ({ id: "cam-1", name: "Gate", host: "192.168.0.50", snapshotUrl: "", enabled: true, x: 0, y: 0, ...patch }) as StudioCamera;
  const draw = (isAdmin: boolean | undefined) => renderToStaticMarkup(createElement(CameraSettings, { t: key => text("en", key), origin: "http://armor.local:8080", cameras: [camera()], onCameraSaved: () => undefined, onCameraDeleted: () => undefined, selectedCameraId: "cam-1", onCameraSelected: () => undefined, discovered: [], discover: () => undefined, isAdmin }));

  it("says that only an administrator edits and shuts the form", () => {
    const viewer = draw(false);
    expect(viewer).toContain(text("en", "cam_admin_only"));
    expect(viewer).toMatch(/<fieldset class="cam-lock" disabled=""/);
    expect(viewer).toMatch(/<button class="primary"[^>]*disabled=""[^>]*>New camera/);
  });
  it("leaves it open for an administrator, and when nobody said (an older screen)", () => {
    for (const isAdmin of [true, undefined]) {
      const html = draw(isAdmin);
      expect(html).not.toContain(text("en", "cam_admin_only"));
      expect(html).not.toMatch(/<fieldset class="cam-lock" disabled=""/);
    }
  });
  it("copes with a camera the server gave without its address, set up by the login it holds", () => {
    const hidden = { id: "c", name: "Gate", snapshotUrl: "", enabled: true, x: 0, y: 0, hasCredentials: true } as unknown as Camera;
    expect(cameraIsConfigured(hidden)).toBe(true);
    expect(cameraIsConfigured({ ...hidden, hasCredentials: false } as Camera)).toBe(false);
    expect(() => draw(false)).not.toThrow();
    expect(() => renderToStaticMarkup(createElement(CameraSettings, { t: key => text("en", key), origin: "http://armor.local:8080", cameras: [hidden as unknown as StudioCamera], onCameraSaved: () => undefined, onCameraDeleted: () => undefined, selectedCameraId: "c", onCameraSelected: () => undefined, discovered: [], discover: () => undefined, isAdmin: false }))).not.toThrow();
  });
});

describe("the time axis of a chart", () => {
  it("puts each sample where its time puts it and not at an even step", () => {
    const { d } = linePath([1, 1, 1], 100, 10, 0, 2, [0, 10_000, 100_000]);
    expect(d).toBe("M0.0 5.0 L10.0 5.0 L100.0 5.0");
  });
  it("breaks the line over a stretch with no samples", () => {
    const { d } = linePath([1, 1, 1, 1], 100, 10, 0, 2, [0, 1000, 2000, 60_000]);
    expect(d.split("M").length - 1).toBe(2);
  });
  it("spreads the values evenly when no instants are given or they do not match", () => {
    expect(linePath([1, 2, 3], 100, 10).d).toBe(linePath([1, 2, 3], 100, 10, undefined, undefined, [0]).d);
  });
  it("names the left end of the axis in seconds or minutes, and nothing without instants", () => {
    expect(axisStart([0, 45_000])).toBe("−45 s");
    expect(axisStart([0, 300_000])).toBe("−5 min");
    expect(axisStart(undefined)).toBe("");
    expect(axisStart([5])).toBe("");
    expect(axisStart([9, 3])).toBe("");
  });
});

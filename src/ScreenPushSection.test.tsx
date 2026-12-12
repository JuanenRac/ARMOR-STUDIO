// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScreenPushSection, screenError, screenOrigin } from "./ScreenPushSection";
import { ApiError, SCREEN_IMAGE_MAX_BYTES, SCREEN_IMAGE_MIN_BYTES, SCREEN_UNREACHABLE, looksLikeSignature, sendFirmwareToScreen } from "./api";
import { screenPushCatalogues } from "./screenPushText";
import { locales, requiredUiKeys, text } from "./i18n";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SCREEN = "https://192.0.2.50";
const SIGNATURE = "ab".repeat(64);
const t = (key: string) => text("en", key);
const image = (size = SCREEN_IMAGE_MIN_BYTES + 10) => new Blob([new Uint8Array(size)]);

type Call = { method: string; url: string; headers: Headers; credentials?: RequestCredentials; body?: unknown };
const calls: Call[] = [];
let answers: Record<string, () => Response | Promise<Response>> = {};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  calls.length = 0;
  answers = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? "GET", url, headers: new Headers(init.headers), credentials: init.credentials, body: init.body });
    const answer = answers[`${init.method ?? "GET"} ${new URL(url).pathname}`];
    return answer ? answer() : json({ ok: true });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("sending a firmware image to the solar screen", () => {
  it("signs in with the account, pushes with the signature and the password, and signs out", async () => {
    await sendFirmwareToScreen(SCREEN, "owner", "secret", image(), SIGNATURE);
    expect(calls.map(call => `${call.method} ${new URL(call.url).pathname}`)).toEqual(["POST /api/v1/login", "POST /api/v1/update/push", "POST /api/v1/logout"]);
    const [login, push, logout] = calls;
    expect(JSON.parse(login.body as string)).toEqual({ user: "owner", password: "secret" });
    for (const call of calls) { expect(call.headers.get("X-Requested-With")).toBe("armor"); expect(call.credentials).toBe("include"); }
    expect(push.headers.get("X-Armor-Signature")).toBe(SIGNATURE);
    expect(push.headers.get("X-Armor-Password")).toBe("secret");
    expect(push.headers.get("Content-Type")).toBe("application/octet-stream");
    expect(push.body).toBeInstanceOf(Blob);
    expect(logout.method).toBe("POST");
  });

  it("signs out even when the screen refuses the image, and says why with the code the screen gave", async () => {
    answers["POST /api/v1/update/push"] = () => json({ error: "push_off" }, 403);
    await expect(sendFirmwareToScreen(SCREEN, "owner", "secret", image(), SIGNATURE)).rejects.toMatchObject({ status: 403, code: "push_off" });
    expect(calls.at(-1)!.url.endsWith("/api/v1/logout")).toBe(true);
  });

  it("does not push when the account is wrong, and does not sign out of a session it never had", async () => {
    answers["POST /api/v1/login"] = () => json({ error: "wrong_credentials" }, 401);
    await expect(sendFirmwareToScreen(SCREEN, "owner", "bad", image(), SIGNATURE)).rejects.toMatchObject({ code: "wrong_credentials" });
    expect(calls).toHaveLength(1);
  });

  it("checks the form of the signature and the size of the image before it signs in to anything", async () => {
    await expect(sendFirmwareToScreen(SCREEN, "o", "p", image(), "not a signature")).rejects.toMatchObject({ code: "signature_invalid" });
    await expect(sendFirmwareToScreen(SCREEN, "o", "p", image(10), SIGNATURE)).rejects.toMatchObject({ code: "image_invalid" });
    await expect(sendFirmwareToScreen(SCREEN, "o", "p", new Blob([new Uint8Array(SCREEN_IMAGE_MAX_BYTES + 1)]), SIGNATURE)).rejects.toMatchObject({ code: "too_big", status: 413 });
    expect(calls).toHaveLength(0);
    expect(looksLikeSignature(` ${SIGNATURE}\n`)).toBe(true);
    expect(looksLikeSignature(SIGNATURE.slice(1))).toBe(false);
    expect(looksLikeSignature(`${"g".repeat(128)}`)).toBe(false);
  });

  it("tells a screen that cannot be reached apart from one that refused", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(sendFirmwareToScreen(SCREEN, "o", "p", image(), SIGNATURE)).rejects.toMatchObject({ code: SCREEN_UNREACHABLE });
  });
});

describe("the card that sends it", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); vi.stubGlobal("confirm", () => true); });
  afterEach(() => { act(() => root.unmount()); host.remove(); });

  const settle = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };
  const find = <T extends Element>(id: string) => host.querySelector<T>(`[data-testid="${id}"]`)!;
  const type = async (id: string, value: string) => {
    const input = find<HTMLInputElement>(id);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  const pick = async (id: string, file: File) => {
    const input = find<HTMLInputElement>(id);
    await act(async () => { Object.defineProperty(input, "files", { value: [file], configurable: true }); input.dispatchEvent(new Event("change", { bubbles: true })); });
  };
  const fill = async () => {
    await type("screen-push-address", "192.0.2.50");
    await type("screen-push-user", "owner");
    await type("screen-push-password", "secret");
    await pick("screen-push-image", new File([new Uint8Array(SCREEN_IMAGE_MIN_BYTES + 10)], "armor_solar_hmi.bin"));
    await pick("screen-push-signature", new File([SIGNATURE], "armor_solar_hmi.bin.sig2"));
  };
  const show = async () => { await act(async () => { root.render(createElement(ScreenPushSection, { t })); }); await settle(); };

  it("keeps the button shut until everything is given, then sends and clears the password", async () => {
    await show();
    expect(find<HTMLButtonElement>("screen-push-send").disabled).toBe(true);
    await fill();
    expect(find<HTMLButtonElement>("screen-push-send").disabled).toBe(false);
    await act(async () => { find<HTMLButtonElement>("screen-push-send").dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await settle(); await settle();
    expect(calls.map(call => new URL(call.url).pathname)).toEqual(["/api/v1/login", "/api/v1/update/push", "/api/v1/logout"]);
    expect(calls[0].url).toBe("https://192.0.2.50/api/v1/login");
    expect(find("screen-push-message").textContent).toContain("took the image");
    expect(find<HTMLInputElement>("screen-push-password").value).toBe("");
  });

  it("sends nothing when the person says no, and tells in words what the screen refused", async () => {
    await show();
    await fill();
    vi.stubGlobal("confirm", () => false);
    await act(async () => { find<HTMLButtonElement>("screen-push-send").dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await settle();
    expect(calls).toHaveLength(0);
    vi.stubGlobal("confirm", () => true);
    answers["POST /api/v1/update/push"] = () => json({ error: "push_off" }, 403);
    await act(async () => { find<HTMLButtonElement>("screen-push-send").dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await settle(); await settle();
    expect(find("screen-push-message").textContent).toContain("\"Firmware from Studio\"");
  });

  it("reads an address typed as a bare host or with a scheme, and refuses what is not one", () => {
    expect(screenOrigin("192.0.2.50")).toBe("https://192.0.2.50");
    expect(screenOrigin(" http://screen.local:8080/path ")).toBe("http://screen.local:8080");
    expect(screenOrigin("")).toBeNull();
    expect(screenOrigin("ftp://192.0.2.50")).toBeNull();
    expect(screenOrigin("javascript:alert(1)")).toBeNull();
  });

  it("names a code it has no words for instead of hiding it", () => {
    expect(screenError(t, new ApiError(422, "signature_invalid"))).toContain("signature");
    expect(screenError(t, new ApiError(500, "something_new"))).toContain("something_new");
  });
});

describe("the words of the screen push", () => {
  const keys = ["sp_title", "sp_help", "sp_address", "sp_user", "sp_password", "sp_image", "sp_signature", "sp_send", "sp_sending", "sp_confirm", "sp_sent", "sp_err_generic", "sp_err_screen_unreachable", "sp_err_push_off", "sp_err_not_signed_in", "sp_err_wrong_credentials", "sp_err_password_required", "sp_err_signature_invalid", "sp_err_image_invalid", "sp_err_too_big", "sp_err_forbidden"];
  it("exist in the eight languages and are all asked for", () => {
    expect(locales).toHaveLength(8);
    const missing: string[] = [];
    for (const locale of locales) for (const key of keys) if ((screenPushCatalogues[locale]?.[key] ?? "").trim() === "") missing.push(`${locale}:${key}`);
    expect(missing).toEqual([]);
    expect(Object.keys(screenPushCatalogues.en).sort()).toEqual([...keys].sort());
    for (const key of keys) expect(requiredUiKeys, key).toContain(key);
  });
});

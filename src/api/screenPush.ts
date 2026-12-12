/**
 * Sending a signed firmware image to the solar screen from Studio (ARMOR-NODE-SOLAR-HMI, POST /api/v1/update/push). The screen is not the server: it has its own address, its own
 * account and its own web session, so the person signs in to it here with that account, and the image goes with the signature of its release (the text of the .sig2 file) and the
 * password of the account once more. The screen decides everything else (its own switch, the signature by the key of the releases, the board, a newer version) and goes back to the
 * previous slot by itself when the new image does not start. Nothing is kept: the password lives in the call.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D). GPL-3.0-or-later.
 */
import { ApiError, endpoint, localSession, refusal, timedFetch } from "./transport";

/** The slot of the screen's application: a smaller body is not an image of its program, a larger one does not fit (core/push_gate.hpp of the screen). */
export const SCREEN_IMAGE_MIN_BYTES = 64 * 1024;
export const SCREEN_IMAGE_MAX_BYTES = 0x600000;
/** The form of a signature of a release, as the screen reads it: 128 hexadecimal digits (an Ed25519 signature) after the optional text around it is left out. */
export const looksLikeSignature = (text: string): boolean => /^[0-9a-fA-F]{128}$/.test(text.trim());

const HEADERS = { Accept: "application/json", "X-Requested-With": "armor" } as const;

/** What an error of the screen is called when it is none of the ones the screen names: the way the call failed before an answer came (no route, a certificate, a page of another origin). */
export const SCREEN_UNREACHABLE = "screen_unreachable";

async function reach<T>(call: () => Promise<T>): Promise<T> {
  try { return await call(); } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, SCREEN_UNREACHABLE);
  }
}

/** Signs in to the web access of the screen (the cookie of its session stays with the browser). */
export async function signInScreen(address: string, user: string, password: string): Promise<void> {
  await reach(async () => {
    const response = await timedFetch(endpoint(address, "/api/v1/login"), { method: "POST", headers: { ...HEADERS, "Content-Type": "application/json" }, ...localSession, body: JSON.stringify({ user, password }) });
    if (!response.ok) throw response.status === 401 ? new ApiError(401, "wrong_credentials") : await refusal(response);
  });
}

/** Ends the session of the screen. Never throws: the screen ends it by itself in time. */
export async function signOutScreen(address: string): Promise<void> {
  try { await timedFetch(endpoint(address, "/api/v1/logout"), { method: "POST", headers: HEADERS, ...localSession }); } catch { /* nothing to do: the session ends by itself */ }
}

/** Hands the screen the image. `signature` is the text of the .sig2 file of the release. Resolves when the screen took it (it then restarts into the new slot); throws an ApiError with the code the screen gave. */
export async function pushImageToScreen(address: string, image: Blob, signature: string, password: string): Promise<void> {
  const signed = signature.trim();
  if (!looksLikeSignature(signed)) throw new ApiError(422, "signature_invalid");
  if (image.size < SCREEN_IMAGE_MIN_BYTES) throw new ApiError(422, "image_invalid");
  if (image.size > SCREEN_IMAGE_MAX_BYTES) throw new ApiError(413, "too_big");
  await reach(async () => {
    const response = await timedFetch(endpoint(address, "/api/v1/update/push"), {
      method: "POST", headers: { ...HEADERS, "Content-Type": "application/octet-stream", "X-Armor-Signature": signed, "X-Armor-Password": password }, ...localSession, body: image,
      signal: AbortSignal.timeout(5 * 60_000),
    });
    if (!response.ok) throw await refusal(response);
  });
}

/** The whole send: sign in, push, sign out. The password is asked once by the person and goes in the two places the screen wants it. */
export async function sendFirmwareToScreen(address: string, user: string, password: string, image: Blob, signature: string): Promise<void> {
  // the form of what is sent is checked before the person is signed in, so a wrong file does not cost a wait after wrong passwords
  if (!looksLikeSignature(signature)) throw new ApiError(422, "signature_invalid");
  if (image.size < SCREEN_IMAGE_MIN_BYTES) throw new ApiError(422, "image_invalid");
  if (image.size > SCREEN_IMAGE_MAX_BYTES) throw new ApiError(413, "too_big");
  await signInScreen(address, user, password);
  try { await pushImageToScreen(address, image, signature, password); } finally { await signOutScreen(address); }
}

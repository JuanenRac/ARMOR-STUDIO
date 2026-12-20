/**
 * Sending a package of the firmware store to the solar screen, ordered from Studio and done by the server (ARMOR-SERVER routes/firmware_screen_push.ts): the server signs in to the
 * screen with the account and password given for this one job, hands it the image over HTTPS pinned to the certificate trusted for its panel and waits for the new version. The page
 * of Studio never calls the screen, so no CORS comes into it. Administrators only; the option `admin.firmware_screen_push` and the store must be on. Nothing is kept here: the
 * password lives in the call that starts the job.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import { ApiError, userCall } from "./transport";

export type ScreenPushStateName = "checking" | "signing_in" | "uploading" | "restarting" | "done" | "failed";
export type ScreenPushJob = {
  id: string; panel_id: string; store_id: string; version: string; state: ScreenPushStateName; started: number; finished?: number;
  version_before?: string; version_after?: string; error?: string; rolled_back?: boolean; sent?: number; total: number; progress: number;
};
export type ScreenPushScreen = { id: string; address: string; label?: string };
export type ScreenPushState = { enabled: boolean; store_enabled?: boolean; busy?: boolean; screens?: ScreenPushScreen[]; latest?: ScreenPushJob };
export type ScreenPushOrder = { panel_id: string; store_id: string; panel_user: string; panel_password: string };

/** The screen takes a password only as printable ASCII (it travels in a header); the server says so too, but Studio tells it before anything is asked. */
export const passwordCanTravel = (password: string): boolean => /^[\x20-\x7e]+$/.test(password);

export const readScreenPush = (origin: string) => userCall<ScreenPushState>(origin, "GET", "/api/v1/admin/firmware/screen-push");
export const readScreenPushJob = (origin: string, id: string) => userCall<ScreenPushJob>(origin, "GET", `/api/v1/admin/firmware/screen-push/${encodeURIComponent(id)}`);

/** Starts the job: resolves with its id; throws an ApiError with the code the server gave (a refusal of the screen comes later, in the job). */
export async function startScreenPush(origin: string, order: ScreenPushOrder): Promise<string> {
  if (!order.panel_user.trim() || !order.panel_password) throw new ApiError(422, "no_panel_login");
  if (!passwordCanTravel(order.panel_password)) throw new ApiError(422, "password_not_sendable");
  const started = await userCall<{ id: string }>(origin, "POST", "/api/v1/admin/firmware/screen-push", { ...order, panel_user: order.panel_user.trim() });
  return started.id;
}

/** Follows a job until it ends, telling each state; the job comes back whether it was done or failed (its `error` says why). */
export async function followScreenPush(origin: string, id: string, onState: (job: ScreenPushJob) => void, options: { everyMs?: number; limitMs?: number } = {}): Promise<ScreenPushJob> {
  const every = options.everyMs ?? 1_500, until = Date.now() + (options.limitMs ?? 20 * 60_000);
  for (;;) {
    const job = await readScreenPushJob(origin, id);
    onState(job);
    if (job.state === "done" || job.state === "failed") return job;
    if (Date.now() > until) throw new ApiError(0, "screen_not_back");
    await new Promise<void>(resolve => setTimeout(resolve, every));
  }
}

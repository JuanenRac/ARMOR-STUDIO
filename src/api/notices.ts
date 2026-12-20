// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
import { userCall } from "./transport";
/** The notice levels (1 to 10) and which of them reach the phones and the other places alarms are sent (see ARMOR-SERVER's notices.ts). */
export type NoticeMine = { min_level: number | null; server_min_level: number; effective_min_level: number };
export type NoticeSettings = { min_level: number; group_window_s: number; group_max_level: number; levels: Record<string, number>; defaults: Record<string, number>; mine: NoticeMine };
export type NoticeChanges = Partial<Pick<NoticeSettings, "min_level" | "group_window_s" | "group_max_level" | "levels">>;
export const readNotices = (origin: string) => userCall<NoticeSettings>(origin, "GET", "/api/v1/notices");
export const saveNotices = (origin: string, changes: NoticeChanges) => userCall<NoticeSettings>(origin, "PUT", "/api/v1/notices", changes);
export const readMyNotices = (origin: string) => userCall<NoticeMine>(origin, "GET", "/api/v1/notices/me");
/** `null` goes back to the minimum of the server. */
export const saveMyNotices = (origin: string, minLevel: number | null) => userCall<NoticeMine>(origin, "PUT", "/api/v1/notices/me", { min_level: minLevel });

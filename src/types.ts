// Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
// GPL-3.0-or-later - see LICENSE
export type AlertLevel = "normal" | "review" | "high";
/** A target as the radar reported it, in the radar's own frame (millimetres); `counted` is false inside an ignore zone. */
export type RadarTarget = { sensor_id: number; track_id: number; x_mm: number; y_mm: number; speed_mm_s: number; counted: boolean };
export type NodeState = { node_id: string; online: boolean; stale?: boolean; timestamp_ms: number; lux: number | null; target_count: number; targets?: RadarTarget[]; alert_level: AlertLevel; /** Where the node's own web panel is, as the node said itself; null until it has. */ panel?: { name: string; firmware: string; ip: string; port: number; contract?: string } | null };
export type SystemState = { mode: "armed" | "disarmed"; /** The arming mode in force; present only while the server has the arming modes turned on. */ arming_mode?: "disarmed" | "away" | "home" | "night"; /** What the alarm panels did about the mode in force; present only while the server syncs the modes to the panels (alarm.mode_panel_sync). */ panel_sync?: import("./api/contract/armor-rest").PanelSync; revision: number; nodes: Record<string, NodeState>; updated_at: string };

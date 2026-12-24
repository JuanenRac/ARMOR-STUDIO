/**
 * What the signed-in person may do and what the server offers, from one place. A server that announces its capabilities (the `capabilities` field of the session) is believed;
 * an older one does not send the field, and then everything the role allowed before stays allowed (and what needs a feature only the new server has stays hidden).
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
import type { Role } from "./api/users";

export type CapabilityAction = "arm" | "disarm" | "acknowledge" | "operate" | "camera_control" | "administer" | "manage_users" | "security_settings";
export type SecurityOptions = {
  "alarm.disarm_pin": "never" | "if_set" | "always";
  "voice.silence_confirmation": "off" | "pin" | "double_turn" | "challenge";
  /** The arming modes Home and Night, the PIN to go to a mode that defends less, and the timetable of the modes (the server announces them only when it has them). */
  "alarm.arming_modes": boolean;
  "alarm.mode_downgrade_pin": "required" | "not_required";
  "alarm.mode_schedule": boolean;
  "alarm.mode_schedule_lowers": boolean;
  /** Choosing a mode also arms the alarm panels with the matching profile (away, stay, night). */
  "alarm.mode_panel_sync": boolean;
  "alarm.config_hash": boolean;
  /** A warning in the alarm centre while the wiring of the siren of a panel is open, shorted or unreadable (on by default). */
  "alarm.siren_fault_notice": boolean;
  "server.zone_feed": boolean;
  "server.zone_feed_signature": boolean;
  "media.rtsp_proxy": boolean;
  "network.login_secure_only": boolean;
  /** The proxy of the node panels may open a panel registered over plain http (off by default). */
  "panel.proxy_http": boolean;
  /** From outside the house, every administrator route is closed by the route itself under the policies operate and view (on by default). */
  "remote.gate_by_route": boolean;
  /** From outside the house, unlocking the root console asks for a code of the second factor besides the password (on by default). */
  "remote.console_second_factor": boolean;
  /** With the signed copy of the alarm states on, only states the panel itself said are signed (off by default). */
  "server.alarm_state_signature_node_only": boolean;
  /** A firmware job from GitHub refuses a version older than the one a node runs, and an image of another kind (on by default). */
  "admin.firmware_refuse_downgrade": boolean;
  /** The server may connect to a camera at any address, not only one of the house (on by default). */
  "cameras.allow_public_hosts": boolean;
  /** A session in use gets a new id and cookie each time it is renewed (off by default). */
  "session.rotate_id": boolean;
  /** The cameras that cover a node take the photo and video of the capture settings when it raises a high alarm (off by default). */
  "capture.on_alarm": boolean;
  /** The most captures one minute of alarms may start in all (1 to 60). */
  "capture.on_alarm_per_min": number;
  /** The console channel also sends small notices of what changed (on by default). */
  "live.events": boolean;
  /** The automations with a schedule trigger run, armed away only (off by default). */
  "vacation.mode": boolean;
  /** The critical commands are published with a nonce and a signature (off by default). */
  "commands.require_sig": boolean;
  /** The orders to the nodes themselves, the battery orders and the policy of the alarm panels are published with a nonce and a signature (off by default). */
  "commands.sign_node_orders": boolean;
  /** The panels of the nodes are served from a second origin and entered with a ticket of one use, so their scripts run without the session of the administrator (off by default). */
  "panel.separate_origin": boolean;
  /** The shared ingest token is no longer accepted from the nodes: each one holds its own (off by default). */
  "nodes.ingest_strict": boolean;
  /** The server may order a solar node to put a battery group in service (a module is taken out, replaced or added) and keeps the book of batteries (off by default). */
  "solar.service": boolean;
  /** The server may order a gateway node to write to a Pylontech battery (off by default). */
  "solar.battery_write": boolean;
  /** The server may order a solar node to change the chemistry and cell limits of a battery port (off by default). */
  "solar.port_settings": boolean;
  /** Studio and the phone may ask the maintenance agent to update the programs of this machine (off by default). */
  "admin.cm5_update": boolean;
  /** An administrator may upload a signed file that updates this machine without GitHub (off by default). */
  "admin.update_bundle": boolean;
  /** The server keeps signed firmware packages for the nodes, the solar screen and its radio chip, and a firmware job may send a kept version (off by default). */
  "admin.firmware_store": boolean;
  /** The server may send a signed package of the store to the solar screen, ordered by an administrator (off by default). */
  "admin.firmware_screen_push": boolean;
  /** Bench mode: a firmware file uploaded to the server may go to the nodes without the signature of a release (off by default; lowers security). */
  "admin.firmware_unsigned_bench": boolean;
  /** The machine offers the Android apps it holds to the phones of the house, and an administrator may upload an APK (off by default). */
  "admin.app_updates": boolean;
  /** An administrator may set up and make encrypted backups of the data directory (off by default). */
  "admin.backup": boolean;
  /** A firmware job from GitHub follows the staged rollout: channel, share of the nodes and the way back (off by default). */
  "admin.firmware_rollout": boolean;
  /** The account of a wall panel may read the check before arming (off by default). */
  "panel.preflight": boolean;
  /** The account of a wall panel may read a still picture of a camera (off by default). */
  "panel.camera_view": boolean;
  /** The account of a wall panel may read the solar equipment cut down for a small screen (off by default). */
  "panel.solar": boolean;
  /** The account of a wall panel may ask the firmware store for a newer version of the solar screen and download it, read only (off by default). */
  "panel.firmware": boolean;
  /** A device command URL aimed at the machine of the server itself is refused when made or changed (on by default). */
  "devices.refuse_local_command_url": boolean;
  "devices.allow_loopback": boolean;
  /** The solar wall screen may have a spoken order written down (off by default). */
  "panel.voice": boolean;
  /** The solar wall screen may silence a battery notice with the PIN of its account (off by default). */
  "panel.silence": boolean;
  /** The account of a wall panel may reset the counters of a battery with its PIN, while writing to batteries is on (off by default). */
  "solar.panel_battery_ops": boolean;
  /** The server listens for an inverter's Wi-Fi dongle and reads it (off by default). */
  "solar.wifi_dongle": boolean;
  /** Devices listed as not critical are switched off when the grid draw is over the limit (off by default). */
  "electrical.load_shedding": boolean;
  /** The server works out and watches the energy balance of the house (off by default). */
  "electrical.balance": boolean;
  /** An administrator may download the public certificate of the local CA of the LAN (off by default). */
  "network.lan_ca": boolean;
  /** Requests from outside the house and the VPN are taken at all (off by default). */
  "network.public_access": boolean;
  /** The server keeps the events of the zones of the vision service in a review timeline (off by default). */
  "vision.timeline": boolean;
  /** The days an entry of the timeline is kept (1 to 3650). */
  "vision.timeline_days": number;
  /** How many days snapshots and recordings are kept, each kind on its own (0 to 3650; 0: the general limit of the server). */
  "media.retention_snapshot_days": number;
  "media.retention_recording_days": number;
  /** The three features of the second phase of ARMOR-VISION that read personal data (all off by default); each can only be on once its acknowledgement of the privacy notice is. */
  "vision.semantic_search": boolean;
  "vision.plates": boolean;
  "vision.faces": boolean;
  "vision.semantic_search_ack": boolean;
  "vision.plates_ack": boolean;
  "vision.faces_ack": boolean;
  /** GET /metrics answers the numbers of the server in the Prometheus text form (needs ARMOR_METRICS_TOKEN). */
  "metrics.prometheus": boolean;
  /** The server pings ARMOR_HEARTBEAT_URL so a service outside the house can tell when it stops. */
  "heartbeat.enabled": boolean;
  /** The server keeps a copy of the node traffic in a file the simulator plays again (off by default); its size limit and rotation are set in the environment of the server. */
  "ingest.recording": boolean;
  "login.country_alert": boolean;
  "electrical.set_aside_old_readings": boolean;
  "voice.multipart_turn": boolean;
  "voice.wake_word": boolean;
  /** Disarming by voice asks for a PIN (off by default). */
  "voice.disarm_pin_required": boolean;
  /** A phone of a signed-in operator or administrator may speak to the voice gateway (off by default). */
  "voice.mobile_turn": boolean;
  /** The secret panic phrase of each person raises the silent duress alarm (off by default), and the quiet time in seconds after one (10 to 3600, 60). */
  "voice.panic_phrase": boolean;
  /** The hidden panic gesture of the apps raises the silent duress alarm (off by default). */
  /** A disarm with the duress PIN leaves the trace of a normal disarm and the session that disarmed sees no alarm (off by default). */
  "alarm.duress_hide_trail": boolean;
  "client.panic_gesture": boolean;
  /** An administrator may make a code of one use and five minutes for the QR that sets up an app (off by default). */
  "client.enrolment_code": boolean;
  /** A signed-in person's phone may tell the server only the word home or away, and the automations may have a presence trigger (off by default). */
  "presence.by_user": boolean;
  /** The observation service judges where each radar track falls in a camera's picture, from the site design (off by default). */
  "ai.spatial": boolean;
  /** The observation service may study the pictures while the system is disarmed and propose areas to ignore (off by default). */
  "ai.learn": boolean;
  "voice.panic_cooldown_s": number;
  "admin.acl_relays": boolean;
  "admin.field_http": boolean;
  "admin.require_masked_agent": boolean;
  "panel.live_events": boolean;
  "client.device_lock": "user" | "sensitive" | "always";
  /** A phone may register a key pair that stays in it and renew its session by signing a challenge (off by default), and how many hours that session lasts (1 to 720, 72). */
  "client.trusted_devices": boolean;
  "client.trusted_session_h": number;
  "nodes.nvs_encryption": "off" | "secrets";
  /** The most audio of a spoken turn and the most spoken answer handed back to the wall panel, in bytes. */
  "voice.turn_max_bytes": number;
  "voice.reply_audio_max_bytes": number;
  /** The alarm said out loud and the sounds of your own for the wall panel (both off by default). */
  "alarm_audio.spoken": boolean;
  "alarm_audio.custom_sounds": boolean;
  /** The summary of a day and the activity heat map for administrators and operators (both off by default). */
  "summary.daily": boolean;
  "vision.heatmap": boolean;
  /** The server takes the activity events of the vision service (off by default). */
  "vision.activity_events": boolean;
  /** How the two reports are tuned: the seconds one may run, how many may wait, how many requests a minute (an older server does not announce them). */
  /** Where the live ARMOR-VISION service listens (empty: not set up) and whether it may be on another machine (off: only this machine). */
  "vision.service_url": string;
  "vision.service_remote": boolean;
  /** Read only: whether the server holds a token for the vision service (the token itself is never sent). */
  "vision.service_token_set": boolean;
  /** What the summary of a day is made from: the days of readings kept, how often a sensor and the house power are logged, and the seconds within which a disarm makes an intrusion a false alarm. */
  "summary.log_days": number;
  /** The most seconds a node may hold back its own offline alerts by announcing maintenance; the server cuts a longer report to this (60 to 86400). */
  "nodes.maintenance_max_s": number;
  "summary.reading_every_s": number;
  "summary.power_every_s": number;
  "summary.false_alarm_s": number;
  "reports.timeout_s": number;
  "reports.queue_max": number;
  "reports.requests_per_minute": number;
};
/** As the server sends it. */
export type AnnouncedCapabilities = {
  version: number;
  actions: Partial<Record<CapabilityAction, boolean>>;
  features: string[];
  security?: Partial<SecurityOptions> & { locked?: string[] };
};
export type Capabilities = {
  /** True when the server announced them; false when they were worked out from the role (an older server). */
  announced: boolean;
  can: (action: CapabilityAction) => boolean;
  has: (feature: string) => boolean;
  security: (Partial<SecurityOptions> & { locked?: string[] }) | null;
};

/** Reads the field of the session; null when it is missing or not the shape of this version. */
export function parseCapabilities(value: unknown): AnnouncedCapabilities | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  if (raw.version !== 1 || typeof raw.actions !== "object" || raw.actions === null) return null;
  const actions: Partial<Record<CapabilityAction, boolean>> = {};
  for (const [key, flag] of Object.entries(raw.actions)) if (typeof flag === "boolean") actions[key as CapabilityAction] = flag;
  const features = Array.isArray(raw.features) ? raw.features.filter((item): item is string => typeof item === "string") : [];
  const security = typeof raw.security === "object" && raw.security !== null ? raw.security as AnnouncedCapabilities["security"] : undefined;
  return { version: 1, actions, features, security };
}

/** What a role could do before the server announced anything: administrators everything, operators everything but the administration, viewers nothing that changes. */
const BY_ROLE: Record<Role, CapabilityAction[]> = {
  admin: ["arm", "disarm", "acknowledge", "operate", "camera_control", "administer", "manage_users", "security_settings"],
  operator: ["arm", "disarm", "acknowledge", "operate", "camera_control"],
  viewer: [],
  panel: [],
};

export function resolveCapabilities(role: Role | undefined, announced: AnnouncedCapabilities | null | undefined): Capabilities {
  if (announced) {
    return {
      announced: true,
      // an action the server did not name is not allowed: a newer action must not appear on its own
      can: action => announced.actions[action] === true,
      has: feature => announced.features.includes(feature),
      security: announced.security ?? null,
    };
  }
  const allowed = new Set(role ? BY_ROLE[role] : []);
  // `security_settings` needs a route that only the new server has: without the announcement it is not offered, whatever the role.
  allowed.delete("security_settings");
  return { announced: false, can: action => allowed.has(action), has: () => false, security: null };
}

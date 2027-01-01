# Studio security model

Studio is a browser console for ARMOR-SERVER. This is what it holds, what it sends and what it trusts.

## Sign-in and session

* A person signs in with a user name and a password. The server answers with an **HttpOnly, SameSite=Strict** cookie; the page cannot read it and no token is ever put in a URL or in storage. The password is sent once and is not kept.
* The session lasts 7 days by default (`ARMOR_STUDIO_SESSION_TTL_MS` on the server). Studio asks the server every minute whether it is still open, and signing out closes it on the server that opened it.
* Roles: **admin**, **operator**, **viewer** (looks, cannot act) and **panel** (the account of a wall panel; it cannot use Studio and is told so). The server decides every action; Studio only hides or disables what the role cannot do.
* Before the password is sent, the sign-in checks the address of the server: it must be http or https and cannot carry a user name or a password. An http address outside the local network (private ranges, loopback, single-label and `.local` names count as local) shows a warning because the password would travel in clear; **Preferences > Sign-in and keyboard** has a switch that refuses it instead (off by default, so the house network and existing installations keep working). The password fields warn when Caps Lock is on, and the sign-in tells a wrong password, too many attempts, a server fault and an unreachable server apart.
* New passwords and PINs are checked while typing (the minimum the server announced and never below 8 characters, not equal to the user name, the repeat equal; PINs of 4 to 10 digits and a duress PIN different from the PIN). The server still decides; this only shows the reason before the request. The limits are in `src/ux/ux.config.json` and cannot be edited below the floor.
* Closing or reloading the tab while a drawing has not reached the server asks the browser to confirm, so an edit made while the server did not answer is not lost by accident.
* Camera video and recordings are shown through addresses the server issues to a signed-in operator, and renewed when they lapse.

## What the browser keeps

* Per server: a copy of the site, electrical, network and alarm drawings (so they are there when the server is not, and an edit made while the connection was down is sent when it returns), the names and addresses of the cameras, and the preferences. Nothing from one server is offered to another.
* Never: a password, a token, a session, a camera or RTSP credential. A snapshot address that carries a login (`user:password@` or `?pwd=`) is refused.
* Signing out empties what the menus hold in memory: the output of the console, the state of a firmware job.
* Everything read back from storage is parsed value by value; an invalid shape is dropped.

## What the page may load

* The static host and the container's nginx send the same headers on every file: `Content-Security-Policy` (own origin, the configured server, and the weather services), `frame-ancestors 'none'`, `nosniff`, `no-referrer`, `Cross-Origin-Opener-Policy: same-origin` and a restrictive `Permissions-Policy`. The camera is the one device it allows, and only to Studio's own page (`camera=(self)`), for the QR reader; microphone and location stay closed.
* The only third parties are the services of the Weather menu (Open-Meteo, RainViewer, EUMETSAT, ArcGIS); they are asked only when the account has a place saved. The estimate of the Solar Designer reads Open-Meteo's past radiation under the same condition.

## In the container

The browser talks only to Studio's own origin; nginx proxies `/api/` to the server and passes the real address of the client (`X-Forwarded-For`), the protocol the person used (`X-Forwarded-Proto`: the one a proxy in front already announced, else the scheme of the connection) and the host with its port, so the server's sign-in limits and audit trail see the person and not the proxy. The server must trust that proxy (`ARMOR_TRUST_PROXY`).

## Orders to the nodes

The health card can restart, pause, put in standby, identify, read and put in maintenance one node or all of them. It is shown to administrators only, and the server checks the role again. Restart, pause and standby need the name of the node (or a word for all of them) typed, and every order needs a recent proof of identity: when the server asks for one, Studio asks you to sign in again before repeating the order. Nothing in the console erases a node, resets it to factory settings or powers it off, and the server and the CM5 cannot be reached this way.

## What the person may do, and the security options of the server

The session answer carries `capabilities`: what the person may do (arm, disarm, acknowledge, operate, camera control, administer, users, security options) and the parts the server offers. Studio shows, hides and disables from that one answer (`src/capabilities.ts`); the server checks the role again on every route, so hiding is a convenience and never the protection. A server that sends no `capabilities` is an older one: the role decides as it always did, and anything that needs a route only the new server has is not offered.

An administrator of a server that offers them sees, in Configuration > Security, seventeen options (four more on a server that has the arming modes, see below), among them the PIN to disarm or silence a siren, what the voice assistant asks before silencing the alarm, whether an alarm panel ties its saved armed state to its zones and PIN, whether the server tells the panels their Zigbee zones and signs those messages, and whether FFmpeg reads the cameras through a local tunnel, and also the logins of the local network, the alert of a sign-in from a new country, whether an electrical channel whose meter stopped answering is set aside, the live events of the wall panel, the lock of a device, the encryption of the storage of the nodes and the limits of the voice audio. Each one starts the way the server always behaved; an option the server's environment fixes is shown and cannot be changed here; choosing a lower one shows a warning and asks first, and the server writes the change in its audit trail.

The button of every node in the lists (radar, inverters, batteries, electrical and wall screens) opens a dialog for the sign-in limit of that node (`system.login_limit_per_minute`, wrong passwords per minute, 0 to 120). It is for administrators; the dialog asks for the login of the node's own panel, sends it once to the server (`POST /api/v1/admin/nodes/settings`) and never keeps it in the browser or in the audit trail. A channel of an electrical node whose meter stopped answering is greyed out and marked `no data` unless the option above is turned off.

## The reports of the server

A server that has them offers two more options in Configuration > Security, both off by default and both asking for a confirmation when they are turned on, because each shows what happens in the house to any administrator or operator: `summary.daily` (the summary of a day: counts, serious alarms, patterns and a text in the language of the installation, made from the alarms the server kept) and `vision.heatmap` (the activity heat map of a camera: how much happened in each part of the scene, from recorded detections; positions only, never pictures). With an option off the server answers 404 to whoever asks, and a viewer or a wall panel is refused either way. Studio only switches them; the server decides who may ask and what leaves it.

## The arming modes of the server

A server that has them offers five more options in Configuration > Security, all off or in their careful state by default: `alarm.arming_modes` (the modes Home and Night besides Away; off, Studio arms and disarms exactly as it always did), `alarm.mode_downgrade_pin` (`required`: going to a mode that defends less than the one in force asks for the PIN of the person, with its lockout and its duress PIN, like a disarm), `alarm.mode_schedule` (the server changes the mode by itself at the times of the timetable; it never disarms and never arms a mode with nothing assigned), `alarm.mode_schedule_lowers` (off: the timetable skips a change that defends less) and `alarm.mode_panel_sync` (off: choosing a mode also asks the alarm panels to arm with the matching profile, and the main screen reports whether they confirmed; a disarm is never sent). Changing `alarm.mode_downgrade_pin` to `not_required` or `alarm.mode_schedule_lowers` to on lowers the security, so Studio shows the warning and asks first, like the other options that lower it.

Studio never decides what a mode defends: the dialog that arms asks the server, which answers `no_zones_assigned` for a mode that defends nothing (Studio asks the person to confirm and sends `confirm_unassigned`) and a PIN error when the change defends less (Studio then asks for the PIN). Home and Night start with nothing assigned. The assignment is made in the Modes tab of the Alarm Designer by an administrator: whole zones (the places of the devices), single sensors, radar nodes and cameras; saving replaces the whole document with the revision that was read, and editing arms nothing. The preflight check before arming is shown when arming from disarmed, as for a plain arm. A wall panel or a node display still shows only armed or disarmed.


## Phones, the panic phrase and the copy of the node traffic

Four more options of the server appear in Configuration > Security for an administrator, each off or in its careful state by default, and each asks before it is turned into the less safe setting:

- `client.trusted_devices` (trusted phones): the phone app keeps a key that never leaves the phone and renews its session by signing a challenge of the server; the hours of that session (1 to 720, 72 by default) are set next to the switch, and a card lists the phones of the person (an administrator sees everybody's) with the way to end each one.
- `voice.panic_phrase` and `voice.panic_cooldown_s`: a secret sentence of the person's own that, said or typed to the voice assistant, raises the silent duress alarm like the duress PIN. Studio sends the phrase once, empties the field at once and never shows or keeps it again. An administrator allows each person in Users (an administrator is allowed unless it is taken away); only the person sets the phrase, and taking the permission away deletes it.
- `alarm.siren_fault_notice`: on by default; turning it off stops the warning that the wiring of a siren is open, shorted or unreadable.
- `ingest.recording`: the server keeps a copy of what the nodes send in a file that the simulator can play again; it never copies the orders to the nodes or any field named like a secret.
- `nodes.ingest_strict`: the shared ingest token is no longer accepted from the nodes, each one holds its own (off by default so boards already in the field keep working; the panel names the nodes that still use the shared token).
- `solar.battery_write`: the server may order a gateway node to write to a Pylontech battery (off by default; turning it on asks first).
- `admin.cm5_update`: Studio may ask the maintenance agent to update the programs of the machine (off by default; turning it on asks first).
- `network.lan_ca`: an administrator may download the public certificate of the local CA of the LAN; the private key is never served. Off by default.
- `admin.require_masked_agent`: the server refuses to open or save an environment file through a maintenance helper that does not hide the secrets itself (409 `agent_not_masking`), so a secret never reaches the server in clear. Off by default: an older helper keeps working and the server hides the secrets for it.
- `panel.voice` and `panel.silence`: what the solar wall screen may do besides reading: have an order said to it written down (nothing is carried out by the server), and silence a battery notice with the PIN of its account (the alarm is still raised and kept). Both are off by default, need the solar readings on a wall screen (`panel.solar`) and ask for a confirmation before being turned on. When the server has `ARMOR_PANEL_VOICE` or `ARMOR_PANEL_SILENCE` set, the environment decides and Studio shows the option as fixed.
- `vision.semantic_search`, `vision.plates`, `vision.faces`: the features of the vision service that read personal data. Each stays off until the privacy notice has been acknowledged (`..._ack`), and the notice cannot be withdrawn while the feature is on.

In Configuration > Updates the card of the automatic security updates carries the switch, the rule for a reboot (never by itself, or inside the window of the night and only when nothing is armed) and, read only, how the packages are signed.

# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary operators (3 distinct personas):**
  - **Quản trị viên (City Admin)** using `apps/web-admin` to manage devices, maps, historical analytics, threshold policies, alarms, and user directories.
  - **Điều hành viên Trung tâm Giám sát (Command Center Operator)** using `apps/desktop-control` to monitor all 3 subsystems simultaneously, execute emergency overrides, and export RPC audit logs.
  - **Kỹ thuật viên hiện trường (Field Technician)** using `apps/mobile-control` to inspect live sensor status, toggle actuators on the move, and acknowledge alerts quickly.
- **Secondary audience:** `CTKT10` (Embedded System Design, Khoa CNTT – HVKTMM) course evaluators reviewing the capstone demo and grading deliverables.

## Product Purpose

Provide an end-to-end Smart City IoT monitoring and two-way control platform built on **ThingsBoard Cloud** and a unified **Wokwi ESP32 MQTT Gateway** (`SmartCity-Gateway-01`) exposing 3 logical devices:
- `Smart-Streetlight-01` (`SmartStreetlight`)
- `Smart-Parking-01` (`SmartParking`)
- `Smart-Environment-01` (`SmartEnvironment`)

Success means live telemetry flows reliably from Wokwi through ThingsBoard Cloud to all 3 clients, two-way RPC commands actuate virtual hardware with measurable round-trip latency (`ms`), threshold updates sync via `SHARED_SCOPE`, and offline Demo Mode enables full UI inspection without external credentials.

## Positioning

A single zero-dependency TypeScript SDK (`@smartcity/tb-client`) with no custom backend or database powers all three role-specialized clients (Admin Web, standalone Windows Desktop `.exe`, and Expo Mobile app) directly against ThingsBoard Cloud's REST, WebSocket, and Two-Way RPC APIs.

## Operating Context

- Evaluated in a university capstone setting (`CTKT10` – HVKTMM) using live Wokwi simulation + ThingsBoard Cloud free 30-day trial.
- Hardware firmware runs cooperative non-blocking `millis()` Finite State Machines (FSMs) with local offline failsafe (`NET:LOCAL` on LCD1602 when Wi-Fi/MQTT drops).
- Demo Mode (`createDemoClient()`) provides stateful in-memory simulation across all 3 apps when live cloud access or Wi-Fi is unavailable.

## Capabilities and Constraints

- **Language & terminology:** Vietnamese UI copy with bilingual IoT technical terms (`AUTO`/`MANUAL`, `FSM`, `AQI`, `lux`, `RPC`, `ms`, and canonical device IDs).
- **Zero custom backend:**
  - `apps/web-admin` resolves browser CORS using Vite dev proxy locally and `netlify.toml` (`/api/*` → `https://thingsboard.cloud/api/:splat`, `status = 200`, `force = true`) in production.
  - `apps/desktop-control` bypasses `file://` CORS by executing ThingsBoard HTTP requests inside Electron's main process over IPC.
  - `apps/mobile-control` connects directly from React Native with `AsyncStorage` session persistence and Expo Go `--tunnel` delivery.
- **Security & privacy:** Never commit `.env`, real ThingsBoard passwords, Gateway Access Tokens, or personal student names/IDs.
- **Trial reproducibility:** ThingsBoard Cloud 30-day trial environments can be recreated via `npm run provision` and exported JSON definitions under `docs/thingsboard-exports/`.

## Brand Commitments

- **Product name:** `SmartCity HVKTMM`
- **Voice & tone:** Concise, operational Vietnamese suited for technical monitoring and control interfaces.

## Evidence on Hand

- Wokwi circuit schematic: `firmware/smartcity_hub/diagram.json` (20 Wokwi-native parts, ADC1-safe analog pins).
- ESP32 Gateway firmware: `firmware/smartcity_hub/sketch.ino` (verified live against ThingsBoard Cloud MQTT Gateway API).
- ThingsBoard export JSONs: `docs/thingsboard-exports/` (3 Device Profiles with Alarm Rules + Overview Dashboard).
- Deployment & operator guide: `docs/DEPLOYMENT_AND_USER_GUIDE.md`.
- Automated verification suite: `scripts/verify-all.mjs` (`npm run verify:all`).
- **Absences (do not fabricate):** No physical ESP32 hardware deployment yet; no real municipal sensor feeds or customer testimonials exist outside Wokwi simulation and in-memory Demo Mode.

## Product Principles

1. **Role-specialized surfaces:** Keep Web (governance & analytics), Desktop (single-screen emergency console & audit log), and Mobile (one-hand field control) focused on their distinct operator workflows.
2. **Operational transparency:** Always surface live connection transport (`WebSocket` / `REST` / `Demo`), FSM state, alarm severity, and RPC round-trip latency (`ms`).
3. **Resilience first:** Preserve local ESP32 failsafe automation, automatic REST polling fallback when WebSocket is unavailable, and in-app Demo Mode.
4. **One shared contract:** All clients consume `@smartcity/tb-client` rather than duplicating ThingsBoard API parsing, auth refresh, or RPC logic.

## Accessibility & Inclusion

- Pair status colors with explicit text labels and icons — never rely on color alone for alarms or device state.
- Use tabular numeric alignment (`tabular-nums`) for live sensor values, timestamps, and latencies to prevent layout jitter.
- Maintain clear keyboard focus and button disabled/loading states while RPC requests are in flight.

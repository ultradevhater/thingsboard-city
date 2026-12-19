# Smart City IoT System (ThingsBoard)

End-to-end Smart City IoT monorepo built on **ThingsBoard Cloud**, **Wokwi ESP32 Gateway**, and an all-TypeScript shared SDK powering **Web**, **Desktop**, and **Mobile** clients.

## Architecture

```text
Wokwi ESP32 Hub (MQTT Gateway API: v1/gateway/*)
  └─ SmartCity-Gateway-01
       ├─ Smart-Streetlight-01  (SmartStreetlight)
       ├─ Smart-Parking-01      (SmartParking)
       └─ Smart-Environment-01  (SmartEnvironment)
              │
              ▼  mqtt.thingsboard.cloud:1883
      ThingsBoard Cloud (REST + WebSocket + Two-Way RPC + Alarms)
              │
              ▼  @smartcity/tb-client
   ┌──────────┼───────────┐
   ▼          ▼           ▼
Web Admin   Desktop     Mobile
(Netlify)  (Electron)   (Expo)
```

No custom backend or database is required. `apps/web-admin` uses Vite dev proxy locally and `netlify.toml` (`/api/*` → `https://thingsboard.cloud/api/:splat`) in production to avoid browser CORS. Desktop calls ThingsBoard from Electron's main process via IPC, and Mobile connects natively.

## Deliverables Map

| # | Deliverable | Path | Key Tech |
| --- | --- | --- | --- |
| 1 | Wokwi Hardware Design | [firmware/smartcity_hub/diagram.json](firmware/smartcity_hub/diagram.json) | ESP32 DevKitC v4, 20 Wokwi-native parts, ADC1-safe analog wiring |
| 2 | ESP32 Gateway Firmware | [firmware/smartcity_hub/sketch.ino](firmware/smartcity_hub/sketch.ino) | Non-blocking `millis()` FSMs, `PubSubClient`, `ArduinoJson`, offline failsafe |
| 3 | Shared SDK & Scripts | [packages/tb-client/](packages/tb-client/) | Zero-dep TypeScript SDK, JWT auto-refresh, WS + polling fallback, provisioner & smoke tests |
| 4 | Admin Website | [apps/web-admin/](apps/web-admin/) | React 19, Vite 6, Tailwind v4, Leaflet, Recharts, Netlify proxy |
| 5 | Desktop Control Center | [apps/desktop-control/](apps/desktop-control/) | Electron 34, IPC fetch, emergency bar, live RPC log + CSV export, Windows portable `.exe` |
| 6 | Mobile Field Controller | [apps/mobile-control/](apps/mobile-control/) | React Native, Expo SDK 58, AsyncStorage, touch brightness slider, EAS APK config |
| — | ThingsBoard Exports | [docs/thingsboard-exports/](docs/thingsboard-exports/) | Device Profiles (with Alarm Rules), Overview Dashboard JSON, reference config |

## Quickstart

### 1. Install Dependencies
```powershell
npm install
npm run build:sdk
```

### 2. Provision ThingsBoard Cloud (Idempotent)
Copy `.env.example` to `.env`, fill in your ThingsBoard Cloud credentials, then run:

```powershell
# Validate local export JSONs without calling ThingsBoard
npm run provision -- --dry-run

# Create 3 Device Profiles, SmartCity-Gateway-01, and 3 logical devices
npm run provision -- --show-token
```

Paste the printed `SmartCity-Gateway-01` Access Token into `TB_GATEWAY_TOKEN` inside `firmware/smartcity_hub/sketch.ino`, then start the Wokwi simulation.

### 3. Smoke Test Live Hardware & RPC
```powershell
# Read latest telemetry & active alarms from all 3 logical devices
npm run smoke

# Round-trip streetlight RPC (MANUAL 80% -> AUTO)
npm run smoke -- --rpc

# Full two-way RPC test across Streetlight, Parking & Environment with latency table
npm run smoke -- --all-rpc
```

### 4. Run / Build Client Applications
```powershell
# Admin Website (http://localhost:5173)
npm run dev:web
npm run build:web

# Desktop Control Center (standalone Windows portable .exe)
npm run package:desktop
# Dev mode (requires Electron binary in node_modules/electron/dist)
npm run dev:desktop

# Mobile Field Controller (Expo Go QR)
npm run dev:mobile:tunnel   # Recommended on campus Wi-Fi / 4G / 5G
npm run dev:mobile          # Same LAN
npm run export:mobile       # Verify Android Hermes bundle
```

### 5. Run Unified Verification Suite
Validates Wokwi/firmware pinout & ADC1 safety, ThingsBoard export JSONs, SDK build/tests/dry-run provisioner, Web build + `netlify.toml`, Desktop build, and Mobile TypeScript + Android export:

```powershell
npm run verify:all
```

## Documentation
- [Deployment & User Guide](docs/DEPLOYMENT_AND_USER_GUIDE.md) — Step-by-step setup, Netlify deploy, `.exe` & Expo Go usage, troubleshooting.
- [Phase 1 ThingsBoard Setup](docs/PHASE1_THINGSBOARD_SETUP.md) — Detailed manual ThingsBoard Cloud setup reference.
- [Project Plan](PROJECT_PLAN.md) — Architecture, pinout, MQTT/RPC contracts, and FSM specifications.

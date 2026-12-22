# Smart City IoT System (ThingsBoard)

[![CI](https://github.com/ultradevhater/thingsboard-city/actions/workflows/ci.yml/badge.svg)](https://github.com/ultradevhater/thingsboard-city/actions/workflows/ci.yml)

A Smart City IoT monorepo built on **ThingsBoard Cloud** and a **Wokwi ESP32 Gateway** (`v1.2.0`), with one shared TypeScript SDK (`@smartcity/tb-client`) powering three client apps: **Web Admin**, **Desktop Console**, and **Mobile App**.

```text
Wokwi ESP32 Hub (MQTT Gateway) ──► ThingsBoard Cloud ──► Web / Desktop / Mobile
```

---

## Core Features

- **ESP32 Gateway Firmware & Wokwi Simulation (`firmware/smartcity_hub/`):** Runs three logical subsystems on one ESP32 (**Smart Streetlight**, **Smart Parking**, **Smart Environment**) with non-blocking FSMs, local failsafe, NVS config persistence, 10s watchdog, offline ring buffer with NTP sync, sensor fault detection, edge KPIs (energy saved, vehicle count), and remote diagnostics/reboot RPCs.
- **ThingsBoard Cloud Automation (`docs/thingsboard-exports/`):** Device profiles with alarm rules (including `SENSOR_FAULT`), District/Zone asset hierarchy, and a cross-device emergency evacuation rule chain.
- **Web Admin Portal (`apps/web-admin/`):** Interactive city map, live KPIs, City Operating Modes, safety/efficiency scores, historical charts with threshold lines, CSV export, alarm management, and hub diagnostics/reboot.
- **Desktop Control Center (`apps/desktop-control/`):** Standalone Electron app (Windows portable `.exe`) with emergency overrides, live RPC log + CSV export, system tray, native OS notifications, alarm chime, and keyboard shortcuts.
- **Mobile Field Controller (`apps/mobile-control/`):** Expo / React Native app for on-site monitoring and control, critical-alert vibration, City Operating Modes, field inspection notes, and standalone Android `.apk` config.
- **Built-in Demo Mode:** All three apps include a one-click Demo Mode with simulated telemetry, alarms, and scenarios—no cloud account required to explore.

---

## How to Set Up

### 1. Install Dependencies
```powershell
npm install
npm run build:sdk
```

### 2. Provision ThingsBoard Cloud
Copy `.env.example` to `.env`, add your ThingsBoard Cloud credentials, then run:

```powershell
npm run provision -- --show-token
```

This creates the Device Profiles, `SmartCity-Gateway-01`, the 3 logical devices, the District/Zone assets, relations, and Emergency Rule Chain.

### 3. Run the Wokwi Simulation
1. Open `firmware/smartcity_hub/` in [Wokwi](https://wokwi.com/) (`diagram.json`, `sketch.ino`, `libraries.txt`, `wokwi.toml`).
2. Paste the printed Gateway Access Token into `TB_GATEWAY_TOKEN` in `firmware/smartcity_hub/sketch.ino`.
3. Click **Start Simulation** (leaves `NET:OK` on the LCD when connected; falls back to local offline mode if unset).

### 4. Run or Build the Client Apps
```powershell
# Web Admin (http://localhost:5173)
npm run dev:web
npm run build:web

# Desktop Control Center (builds portable Windows .exe)
npm run package:desktop

# Mobile App (Expo Go)
npm run dev:mobile:tunnel   # Works across Wi-Fi / 4G / 5G
```

### 5. Verify Everything
```powershell
npm run verify:all
```

For detailed deployment steps, Netlify hosting, `.apk` builds, and troubleshooting, see [docs/DEPLOYMENT_AND_USER_GUIDE.md](docs/DEPLOYMENT_AND_USER_GUIDE.md).

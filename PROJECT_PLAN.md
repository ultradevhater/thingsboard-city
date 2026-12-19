# Smart City IoT System on ThingsBoard — Engineering & Execution Plan

- **Course:** Thiết kế hệ thống nhúng (*Embedded System Design* – `CTKT10`, Khoa CNTT – HVKTMM)
- **Topic (Group 3):** Phát triển hệ thống Smart City dựa trên ThingsBoard
- **Team Members:**
  - `CT080216` – Vũ Nguyễn Hà
  - `CT080211` – Nguyễn Đức Dương
  - `CT080234` – Dương Đức Lương
- **Strategy:** Ship as fast as possible with zero server-ops overhead, one Wokwi simulation hub, one shared TypeScript SDK, and purpose-built Vietnamese UIs across Web, Desktop, and Mobile.

---

## 1. Smart City Use-Case & Subsystem Scope

To eliminate multi-tab Wokwi lag and simplify the live grading demo, all 3 Smart City subsystems are wired onto **1 unified ESP32 Wokwi hub** (`SmartCity-Gateway-01`). Using the **ThingsBoard MQTT Gateway API**, this single ESP32 registers and manages **3 independent logical devices** in ThingsBoard Cloud—complete with individual Device Profiles, map coordinates, alarms, shared-attribute thresholds, and two-way RPC commands.

### 1.1 Subsystems Overview

| Logical Device Name | Device Profile | Smart City Function | Local Auto Mode (Default) | Remote RPC Overrides |
| --- | --- | --- | --- | --- |
| `Smart-Streetlight-01` | `SmartStreetlight` | Adaptive street lighting | LDR detects dusk → dims LED to `idleBrightness` (30%); PIR detects motion → boosts to `activeBrightness` (100%) for `motionHoldSec` (10s); turns OFF in daylight. | `setLight` (AUTO/MANUAL, on/off, brightness 0–100%) |
| `Smart-Parking-01` | `SmartParking` | Smart parking slot & barrier gate | HC-SR04 measures distance; `< occupiedDistanceCm` (25 cm) marks slot occupied (Red LED ON, Green OFF). Entry button opens servo gate to 90° if vacant, auto-closes after `gateAutoCloseSec` (5s). | `setGate` (AUTO/MANUAL, open/close, emergency open) |
| `Smart-Environment-01` | `SmartEnvironment` | Air quality, weather & flood safety station | Reads DHT22 (temp/humidity), MQ-2 (gas/AQI), and flood potentiometer (water level %). Any breach activates red warning LED, alarm buzzer, and LCD alert banner. | `setAlarm` (mute/unmute buzzer, test alarm), `setLcdPage` (cycle/pin LCD screen) |

### 1.2 Wokwi Hardware & ESP32 Pinout Table (`board-esp32-devkit-c-v4`)

All parts are 100% Wokwi-native. All analog sensors are strictly placed on **ADC1** (`GPIO34/36/39`) because ESP32 **ADC2 cannot be used alongside Wi-Fi**. Boot-strapping pins (`GPIO0, 2, 5, 12, 15`), UART0 (`GPIO1, 3`), and SPI flash pins (`GPIO6–11`) are deliberately left untouched.

| Subsystem | Wokwi Part Type | Signal / Role | ESP32 Pin | Pin Notes |
| --- | --- | --- | --- | --- |
| **Core** | `board-esp32-devkit-c-v4` | MCU + `Wokwi-GUEST` Wi-Fi | — | 5V/3.3V & shared GND rail |
| **Streetlight** | `wokwi-photoresistor-sensor` | `AO` (Ambient Light) | `GPIO34` | ADC1_CH6 (input-only, Wi-Fi safe) |
| **Streetlight** | `wokwi-pir-motion-sensor` | `OUT` (Motion) | `GPIO33` | Digital IN |
| **Streetlight** | `wokwi-led` (yellow) + 220 Ω | PWM Streetlight | `GPIO25` | PWM OUT (0–255 / 0–100%) |
| **Parking** | `wokwi-hc-sr04` | `TRIG` / `ECHO` | `GPIO26` / `GPIO35` | `GPIO26` OUT, `GPIO35` IN (input-only) |
| **Parking** | `wokwi-servo` | Barrier Gate (0°–90°) | `GPIO18` | PWM via `ESP32Servo` |
| **Parking** | `wokwi-led` (green) + 220 Ω | Slot Vacant | `GPIO19` | Digital OUT |
| **Parking** | `wokwi-led` (red) + 220 Ω | Slot Occupied | `GPIO23` | Digital OUT |
| **Parking** | `wokwi-pushbutton` | Gate Entry Trigger | `GPIO13` | `INPUT_PULLUP` to GND |
| **Environment** | `wokwi-dht22` | `SDA` (Temp & Humidity) | `GPIO4` | Digital I/O |
| **Environment** | `wokwi-gas-sensor` (MQ-2) | `AOUT` (Gas / AQI) | `GPIO36` (`VP`) | ADC1_CH0 (input-only, Wi-Fi safe) |
| **Environment** | `wokwi-slide-potentiometer` | `SIG` (Water / Flood Level) | `GPIO39` (`VN`) | ADC1_CH3 (input-only, Wi-Fi safe) |
| **Environment** | `wokwi-buzzer` | Safety Alarm Sounder | `GPIO27` | Tone / PWM OUT |
| **Environment** | `wokwi-led` (red) + 220 Ω | Environment Warning LED | `GPIO14` | Digital OUT |
| **Environment** | `wokwi-lcd1602` (`pins: i2c`) | `SDA` / `SCL` (addr `0x27`) | `GPIO21` / `GPIO22` | Hardware I2C bus |
| **Environment** | `wokwi-pushbutton` | Local Mute / LCD Page | `GPIO16` | `INPUT_PULLUP` to GND |

---

## 2. System Architecture & Data/Control Flows

No custom backend or database is required. All three client applications share a single TypeScript SDK (`packages/tb-client`) that authenticates via ThingsBoard JWT and calls ThingsBoard Cloud REST/RPC/WebSocket APIs directly.

```mermaid
flowchart LR
    subgraph Wokwi["Wokwi Cloud Simulation (1 Project)"]
        ESP["ESP32 Hub Firmware\n(Non-blocking FSMs + Local Failsafe)"]
        S1["Streetlight\nLDR + PIR + PWM LED"]
        S2["Parking\nHC-SR04 + Servo + LEDs + Btn"]
        S3["Environment\nDHT22 + MQ2 + Flood + Buzzer + LCD"]
        S1 <--> ESP
        S2 <--> ESP
        S3 <--> ESP
    end

    subgraph TB["ThingsBoard Cloud (thingsboard.cloud)"]
        MQTT["MQTT Broker\nmqtt.thingsboard.cloud:1883\nGateway API (v1/gateway/*)"]
        RC["Rule Chains & Alarm Rules\n(SmartStreetlight / SmartParking / SmartEnvironment)"]
        DB["Time-Series & Attributes DB\n+ Device/User Registry"]
        API["REST / Two-Way RPC / WebSocket API\n(JWT Auth)"]
        MQTT <--> RC
        RC <--> DB
        DB <--> API
    end

    subgraph Clients["All-TypeScript Monorepo (Shared @smartcity/tb-client)"]
        PROXY["Vite Dev Proxy / Netlify Rewrite\n(/api/* -> thingsboard.cloud/api/*)"]
        WEB["Admin Website\n(React + Vite + Tailwind)\nMap, Devices, Charts, Config, Alarms"]
        DESK["Desktop App (.exe)\n(Electron + React)\nOperator Console, Overrides, Event Log"]
        MOB["Mobile App (Expo Go / APK)\n(React Native + Expo)\nQuick Field Controls & Alerts"]
    end

    ESP <-->|"Wokwi-GUEST Wi-Fi\nMQTT Gateway API"| MQTT
    WEB <-->|"HTTPS (via Proxy)"| PROXY
    PROXY <-->|"HTTPS"| API
    DESK <-->|"HTTPS + WSS (Direct)"| API
    MOB <-->|"HTTPS + WSS (Direct)"| API
```

### 2.1 MQTT Gateway Protocol Contracts (ESP32 ↔ ThingsBoard Cloud)

- **Broker:** `mqtt.thingsboard.cloud`, Port `1883`
- **Auth:** Username = `<GATEWAY_ACCESS_TOKEN>`, Password = *(empty)*
- **Critical Firmware Setting:** Call `mqtt.setBufferSize(2048)` on `PubSubClient` (default 256 B silently drops Gateway payloads).

#### A. Device Registration on Connect (`v1/gateway/connect`)
```json
{"device": "Smart-Streetlight-01", "type": "SmartStreetlight"}
{"device": "Smart-Parking-01", "type": "SmartParking"}
{"device": "Smart-Environment-01", "type": "SmartEnvironment"}
```

#### B. Periodic Telemetry (`v1/gateway/telemetry`, every 2.5s or on state change)
*(Omitting `ts` lets ThingsBoard apply server-side timestamps—no NTP client required.)*
```json
{
  "Smart-Streetlight-01": [
    {"values": {"lux": 180, "motion": true, "lampOn": true, "brightness": 100, "mode": "AUTO"}}
  ],
  "Smart-Parking-01": [
    {"values": {"distanceCm": 12.4, "occupied": true, "gateOpen": false, "gateAngle": 0, "mode": "AUTO"}}
  ],
  "Smart-Environment-01": [
    {"values": {"temperature": 31.5, "humidity": 68.0, "aqi": 420, "waterLevelPct": 25, "alarmActive": false, "buzzerMuted": false}}
  ]
}
```

#### C. Shared Attributes (Thresholds pushed from Admin Web → ESP32 via `v1/gateway/attributes`)
| Device | Shared Attribute Keys & Default Values |
| --- | --- |
| `Smart-Streetlight-01` | `luxThreshold: 400`, `idleBrightness: 30`, `activeBrightness: 100`, `motionHoldSec: 10` |
| `Smart-Parking-01` | `occupiedDistanceCm: 25`, `gateAutoCloseSec: 5` |
| `Smart-Environment-01` | `tempAlarmThreshold: 38.0`, `aqiAlarmThreshold: 600`, `floodAlarmThreshold: 75` |

Incoming update format on `v1/gateway/attributes`:
```json
{"device": "Smart-Streetlight-01", "data": {"luxThreshold": 350, "idleBrightness": 25}}
```

#### D. Two-Way RPC Commands (Clients → ThingsBoard `POST /api/rpc/twoway/{deviceId}` → ESP32 `v1/gateway/rpc`)

| Device | `method` | `params` Schema | Firmware Response `data` |
| --- | --- | --- | --- |
| `Smart-Streetlight-01` | `setLight` | `{"mode": "AUTO" \| "MANUAL", "on": true, "brightness": 80}` | `{"ok": true, "mode": "MANUAL", "lampOn": true, "brightness": 80}` |
| `Smart-Parking-01` | `setGate` | `{"mode": "AUTO" \| "MANUAL", "action": "OPEN" \| "CLOSE" \| "EMERGENCY_OPEN"}` | `{"ok": true, "mode": "MANUAL", "gateOpen": true, "gateAngle": 90}` |
| `Smart-Environment-01` | `setAlarm` | `{"action": "MUTE" \| "UNMUTE" \| "TEST"}` | `{"ok": true, "alarmActive": false, "buzzerMuted": true}` |
| `Smart-Environment-01` | `setLcdPage` | `{"page": 0 \| 1 \| 2 \| "NEXT"}` | `{"ok": true, "page": 1}` |
| *Any device* | `getState` | `{}` | Full current state snapshot of that subsystem |

---

## 3. ThingsBoard Cloud Configuration Plan

1. **Gateway & Logical Devices:**
   - Create `SmartCity-Gateway-01` with **"Is gateway"** enabled; copy its Access Token into firmware.
   - Start Wokwi once to auto-provision `Smart-Streetlight-01`, `Smart-Parking-01`, and `Smart-Environment-01`.
   - Set **Server Attributes** on each logical device for the Admin Website city map:
     - `latitude`, `longitude` (e.g., clustered around HVKTMM / Hà Nội: `20.9809, 105.7962`)
     - `zone` (e.g., `"Khu A - Đường chính"`, `"Bãi đỗ xe Cổng 1"`, `"Trạm quan trắc Trung tâm"`), `displayName`.
2. **Device Profiles & Alarm Rules (No-Code inside ThingsBoard):**
   - `SmartStreetlight`: Alarm `HIGH_POWER_MANUAL` (Minor) if `mode == "MANUAL"` and `brightness == 100` for > 30 min (demo: > 1 min).
   - `SmartParking`: Alarm `PARKING_FULL` (Warning) when `occupied == true`.
   - `SmartEnvironment`:
     - `HIGH_TEMP` (Major) when `temperature > 38`
     - `GAS_AQI_CRITICAL` (Critical) when `aqi > 600`
     - `FLOOD_CRITICAL` (Critical) when `waterLevelPct > 75`
     - Auto-clear conditions when values drop below hysteresis thresholds.
3. **Rule Chain (`SmartCity Root Rule Chain`):**
   - Route incoming telemetry → **Device Profile Node** (triggers/clears Alarms automatically) → **Save Timeseries**.
   - Optional **Cross-Subsystem Automation Rule** (great talking point in defense!): if `Smart-Environment-01` triggers `FLOOD_CRITICAL` or `GAS_AQI_CRITICAL`, a Rule Chain **Originator Attributes / RPC Call Request** node can automatically command `Smart-Streetlight-01` to 100% brightness and `Smart-Parking-01` to `EMERGENCY_OPEN`!
4. **ThingsBoard Native Dashboard:**
   - Create 1 backup ThingsBoard dashboard ("Smart City Monitor") showing the OpenStreetMap widget, live gauges, time-series graphs, and alarm table — used both for grading verification and as a live demo fallback.
5. **Authentication Flow for Client Apps:**
   - Login via `POST /api/auth/login` (Tenant Admin or Customer Operator credentials) → store `token` & `refreshToken`.
   - Auto-refresh via `POST /api/auth/token` on HTTP 401.

---

## 4. Recommended Unified Tech Stack

| Layer | Chosen Stack | Why It's Fastest for This Team |
| --- | --- | --- |
| **Firmware & Hardware** | Arduino C++ on Wokwi (`ESP32`, `PubSubClient`, `ArduinoJson`, `DHT`, `ESP32Servo`, `LiquidCrystal_I2C`) | Native Wokwi libraries (`libraries.txt`), zero local compiler needed to simulate/test. |
| **Monorepo** | **npm Workspaces** (Node.js already installed) | Zero extra package managers (`pnpm` not needed); instant shared `@smartcity/tb-client` imports. |
| **Shared SDK** | TypeScript (`@smartcity/tb-client`) | Single source of truth for auth, telemetry, attributes, RPC, alarms, and TypeScript models used by all 3 apps. |
| **Admin Website** | **React 19 + Vite + TypeScript + Tailwind CSS + Recharts + Leaflet** | Fast build, clean Vietnamese admin UI, interactive city map, deploys to Netlify/Vercel in 2 minutes with `/api/*` proxy rewrite. |
| **Desktop App** | **Electron + Vite + React + Tailwind + `electron-builder`** | Reuses React/Tailwind patterns directly; packages to a standalone Windows `.exe` with zero Rust/C++ SDK installs. |
| **Mobile App** | **React Native + Expo + TypeScript** | Instant phone demo via **Expo Go** QR scan (no Android Studio setup needed); optional cloud `.apk` build via EAS. |
| **Live Updates Transport** | Adaptive: WebSocket (`/api/ws/plugins/telemetry`) + automatic 2s REST polling fallback | Direct WSS works in Electron/Mobile/local Vite; 2s polling guarantees live updates even behind Netlify/Vercel static HTTP proxy. |

---

## 5. Detailed Specification per Deliverable

### 5.1 Monorepo Structure (`smartcity/`)

```text
smartcity/
├── PROJECT_PLAN.md
├── package.json                       # npm workspaces root
├── firmware/
│   └── smartcity_hub/
│       ├── wokwi.toml                 # Optional Wokwi VS Code config
│       ├── diagram.json               # Wokwi circuit schematic
│       ├── libraries.txt              # Wokwi Arduino dependencies
│       └── sketch.ino                 # Non-blocking FSM + TB Gateway MQTT
├── packages/
│   └── tb-client/                     # Shared ThingsBoard REST/RPC/WS SDK
│       ├── src/
│       │   ├── client.ts              # Auth + HTTP wrapper + 401 refresh
│       │   ├── devices.ts             # Device CRUD, tokens, server attrs
│       │   ├── telemetry.ts           # Latest/history + adaptive live poller/WS
│       │   ├── rpc.ts                 # Typed RPC helpers (setLight, setGate, setAlarm)
│       │   ├── alarms.ts              # List, ack, clear alarms
│       │   └── types.ts               # Shared Smart City telemetry/config types
│       └── package.json
├── apps/
│   ├── web-admin/                     # Deliverable 3: Website quản trị hệ thống
│   │   ├── netlify.toml               # /api/* -> https://thingsboard.cloud/api/:splat
│   │   ├── vite.config.ts             # Dev proxy for /api & /api/ws
│   │   └── src/pages/                 # Dashboard, Map, Devices, Config, Alarms, Users
│   ├── desktop-control/               # Deliverable 5: Phần mềm Desktop điều khiển
│   │   ├── electron/main.ts           # Window, tray/status, build config
│   │   └── src/                       # Operator Console, Emergency Bar, Live Log
│   └── mobile-control/                # Deliverable 4: App điều khiển trên điện thoại
│       ├── app.json                   # Expo config
│       └── src/screens/               # Login, Home Cards, Device Control, Alerts
└── docs/
    ├── thingsboard-exports/           # Exported Rule Chain & Dashboard JSONs
    ├── report/                        # Word report assets & diagrams
    └── slides/                        # Presentation slides
```

### 5.2 Deliverable 1 & 2: Wokwi Design & Firmware FSM

- **Architecture:** Cooperative non-blocking super-loop driven by `millis()` (no blocking `delay()` inside `loop()`).
- **Per-Subsystem Finite State Machines (explicitly documented for `CTKT10` Chapter 2):**
  1. **Streetlight FSM:** `DAY_OFF` → (dark) → `NIGHT_IDLE (30%)` → (PIR motion) → `NIGHT_ACTIVE (100%)` → (hold timer expires) → `NIGHT_IDLE`; any state ↔ `MANUAL_OVERRIDE` via `setLight` RPC.
  2. **Parking FSM:** `VACANT_CLOSED` → (entry btn pressed) → `GATE_OPENING (90°)` → (car enters or timeout) → `GATE_CLOSING (0°)` → `OCCUPIED_CLOSED` (or `VACANT_CLOSED`); any state ↔ `MANUAL_OVERRIDE` / `EMERGENCY_OPEN` via `setGate` RPC.
  3. **Environment FSM:** `NORMAL` → (temp/AQI/flood > threshold) → `ALERT_SOUNDING` → (local btn or `setAlarm(MUTE)`) → `ALERT_MUTED` → (values back to normal) → `NORMAL`.
- **Wi-Fi / MQTT Failsafe:** Reconnect timer attempts Wi-Fi/MQTT every 5 seconds without halting sensor polling, servo/LED updates, or LCD cycling. LCD line 2 shows `NET:OK` vs `NET:LOCAL`.

### 5.3 Deliverable 3: Website Quản Trị Hệ Thống (`apps/web-admin` – Vietnamese UI)

Target persona: **Quản trị viên hệ thống đô thị thông minh (City Admin)**
- **Trang Đăng nhập:** Đăng nhập tài khoản ThingsBoard (hiển thị vai trò Tenant Admin).
- **Tổng quan & Bản đồ Đô thị (Overview & City Map):** KPI cards (thiết bị hoạt động, cảnh báo đang mở, chỉ số môi trường) + bản đồ Leaflet hiển thị 3 điểm thiết bị đổi màu theo trạng thái/cảnh báo, click xem telemetry trực tiếp.
- **Quản lý Thiết bị (Devices CRUD):** Danh sách thiết bị, thêm/xóa thiết bị mới trên ThingsBoard, xem Access Token, chỉnh sửa vị trí (kinh độ/vĩ độ) & khu vực (`SERVER_SCOPE`).
- **Biểu đồ Lịch sử (Analytics):** Biểu đồ Recharts theo thời gian (Nhiệt độ, Độ ẩm, AQI, Mực nước, Cường độ sáng) với bộ lọc 15 phút / 1 giờ / 24 giờ.
- **Cấu hình Ngưỡng Tự động (Threshold Policy):** Chỉnh sửa `SHARED_SCOPE` attributes (`luxThreshold`, `occupiedDistanceCm`, `tempAlarmThreshold`, `aqiAlarmThreshold`, `floodAlarmThreshold`) và đồng bộ tức thì xuống ESP32.
- **Quản lý Cảnh báo & Người dùng (Alarms & Users):** Danh sách cảnh báo từ ThingsBoard với nút **Xác nhận (Ack)** / **Xóa (Clear)** + màn hình xem danh sách khách hàng/người vận hành ThingsBoard.

### 5.4 Deliverable 4: App Điều Khiển Điện Thoại (`apps/mobile-control` – Vietnamese UI)

Target persona: **Kỹ thuật viên hiện trường / Người vận hành di động (Field Operator)**
- **Đăng nhập:** Lưu cấu hình ThingsBoard host + JWT (`AsyncStorage`).
- **Màn hình Giám sát nhanh (Live Cards):** 3 thẻ trực quan cho Đèn đường, Bãi đỗ xe, Trạm môi trường với trạng thái online/offline và giá trị cảm biến cập nhật liên tục.
- **Màn hình Điều khiển nhanh (Quick Control):**
  - Đèn đường: chuyển chế độ `Tự động / Thủ công`, công tắc Bật/Tắt, thanh trượt độ sáng `0–100%`.
  - Bãi đỗ xe: hiển thị `Trống / Có xe`, nút `Mở rào chắn` / `Đóng rào chắn` / `Trả về Tự động`.
  - Môi trường: nút `Tắt còi báo động`, `Kiểm tra còi`, `Đổi trang LCD`.
- **Màn hình Cảnh báo (Alerts):** Danh sách cảnh báo chưa xử lý + vuốt/chạm để xác nhận nhanh.

### 5.5 Deliverable 5: Phần Mềm Desktop Điều Khiển (`apps/desktop-control` – Vietnamese UI)

Target persona: **Điều hành viên Trung tâm Giám sát (Command Center Operator)**
- **Thanh Trạng thái & Điều khiển Khẩn cấp (Top Command Bar):** Trạng thái kết nối ThingsBoard Cloud, nút tác vụ khẩn cấp toàn đô thị: **`Bật toàn bộ đèn 100%`**, **`Mở khẩn cấp rào chắn`**, **`Tắt tất cả còi báo động`**, **`Khôi phục chế độ Tự động`**.
- **Bảng Điều khiển Đa thiết bị (Multi-Device Control Grid):** 3 panel đồng thời không cần chuyển trang — hiển thị thông số thời gian thực, trạng thái FSM hiện tại, và nút gửi lệnh RPC tức thì với phản hồi latency (`ms`).
- **Nhật ký Sự kiện & Lệnh RPC (Live Console):** Bảng log thời gian thực ghi lại mọi lệnh RPC đã gửi, payload phản hồi từ ESP32, và cảnh báo mới phát sinh (có nút xuất log CSV phục vụ kiểm chứng).
- **Đóng gói:** `npm run build:win` tạo file thực thi Windows `.exe` (`portable` hoặc `NSIS` installer) qua `electron-builder`.

---

## 6. Fast-Track Execution Roadmap

Structured in sequential, dependency-driven phases so each layer is verified end-to-end before moving on.

| Phase | Goal | Concrete Outputs & Verification Gate |
| --- | --- | --- |
| **Phase 1: Platform & Wokwi Hub** | Stand up ThingsBoard Cloud + full Wokwi ESP32 Gateway simulation | ThingsBoard Cloud account + `SmartCity-Gateway-01` + 3 Device Profiles/Alarms; `firmware/smartcity_hub/diagram.json` + `sketch.ino`. **Gate:** Sensor sliders in Wokwi update telemetry in ThingsBoard within 3s; manual RPC from ThingsBoard UI moves servo/LED/buzzer. |
| **Phase 2: Monorepo & Shared SDK** | Scaffold npm workspace + `@smartcity/tb-client` | Typed auth, devices, telemetry/poller, attributes, alarms, RPC functions. **Gate:** Node CLI smoke script logs in, reads latest telemetry of all 3 devices, and sends a two-way RPC to toggle the Wokwi streetlight LED. |
| **Phase 3: Admin Website** | Build & deploy `apps/web-admin` | All Vietnamese Admin screens + Vite proxy + `netlify.toml` rewrite. **Gate:** Deployed live URL loads map, historical charts, edits `luxThreshold` (reflected in Wokwi Serial), and acknowledges an alarm. |
| **Phase 4: Desktop App** | Build & package `apps/desktop-control` | Electron Operator Console + Emergency Bar + Live RPC Console + Windows `.exe`. **Gate:** Standalone `.exe` runs without dev server, executes emergency master override on Wokwi, logs RPC response. |
| **Phase 5: Mobile App** | Build `apps/mobile-control` (Expo) | Login, Live Cards, Quick Controls, Alerts. **Gate:** Scanning Expo Go QR code on a phone displays live Wokwi DHT22/HC-SR04 values and opens the Wokwi servo gate. |
| **Phase 6: Polish, Report & Demo Rehearsal** | Cross-platform end-to-end test + `CTKT10` docs | Exported ThingsBoard JSONs, screenshots/recordings, Word report, Slides, rehearsed 5-minute demo script. |

*(Optional for grading paperwork: if the lecturer asks for a 3-member contribution table in the Word report, map **Member 1** → Wokwi Hardware, Firmware & ThingsBoard; **Member 2** → Shared SDK & Admin Website; **Member 3** → Desktop App, Mobile App & Testing/Docs.)*

---

## 7. Academic Report & Slide Outline (`CTKT10` Alignment)

Aligned directly with `SubjectIntroduction.ppt` and Chapters 1–5 of `HocLieuTKNhung`:

### 7.1 Word Report Structure (*Báo cáo đồ án môn Thiết kế hệ thống nhúng*)
- **Lời mở đầu:** Bối cảnh đô thị thông minh, mục tiêu đề tài, phạm vi thực hiện.
- **Chương 1: Tổng quan về hệ thống nhúng, IoT và nền tảng ThingsBoard**
  - Phân lớp ứng dụng IoT (`Server + Desktop + Mobile + Board nhúng` — bám sát Chương 1).
  - Phương pháp thiết kế dựa trên nền tảng (*Platform-based design*) với ESP32 & ThingsBoard.
  - Khảo sát các bài toán Smart City và lý do chọn 3 phân hệ (Chiếu sáng, Đỗ xe, Môi trường).
- **Chương 2: Phân tích và mô hình hóa thiết kế hệ thống** *(liên kết trực tiếp Chương 2 & 3)*
  - Kiến trúc tổng thể & mô hình hóa truyền thông (tầng vật lý Wi-Fi → TCP/IP → MQTT Gateway API / HTTPS REST / WebSocket).
  - Mô hình tính toán dựa trên trạng thái (**FSM**) cho từng phân hệ điều khiển và cơ chế Failsafe khi mất mạng.
  - Đặc tả dữ liệu Telemetry, Shared Attributes, Two-Way RPC và Rule Chain trên ThingsBoard.
- **Chương 3: Thiết kế phần cứng mô phỏng (Wokwi) và xây dựng Firmware**
  - Lựa chọn linh kiện, phân tích thông số cảm biến/cơ cấu chấp hành và bảng ánh xạ chân ESP32 (giải thích tránh xung đột ADC2 với Wi-Fi).
  - Sơ đồ mạch nguyên lý trên Wokwi (`diagram.json`).
  - Kiến trúc chương trình nhúng không nghẽn (`millis()`), quản lý kết nối MQTT Gateway và xử lý ngắt/nút nhấn.
- **Chương 4: Xây dựng các ứng dụng quản trị và điều khiển đa nền tảng**
  - Thiết kế thư viện lõi dùng chung `@smartcity/tb-client` và xử lý bảo mật JWT / CORS Proxy.
  - Website quản trị hệ thống (React + Vite + Leaflet + Recharts).
  - Phần mềm Desktop điều khiển trung tâm (Electron + đóng gói `.exe`).
  - Ứng dụng di động điều khiển hiện trường (React Native / Expo).
- **Chương 5: Kiểm chứng mô phỏng, thực nghiệm và đánh giá** *(liên kết Chương 3: Kiểm chứng dựa trên mô phỏng)*
  - Kịch bản kiểm thử từng phân hệ (Auto mode, Manual RPC, Threshold sync, Alarm trigger/ack, Offline failsafe).
  - Bảng đo độ trễ truyền nhận Telemetry & RPC từ Wokwi ↔ ThingsBoard ↔ Web/Desktop/Mobile.
  - Ưu điểm, hạn chế và hướng phát triển (triển khai board ESP32 thật, thêm LoRaWAN/NB-IoT, tích hợp AI camera).
- **Tài liệu tham khảo & Phụ lục:** Hướng dẫn cài đặt, triển khai và sử dụng.

### 7.2 Presentation Slides Outline (12–15 Slides)
1. Trang bìa (Đề tài, Nhóm 3, GVHD).
2. Bài toán & mục tiêu Smart City (5 yêu cầu đầu ra).
3. Kiến trúc tổng thể hệ thống (4 lớp IoT + sơ đồ luồng dữ liệu).
4. Mô hình hóa thiết kế: FSM 3 phân hệ & giao thức MQTT Gateway API.
5. Thiết kế phần cứng trên Wokwi & bảng kết nối chân ESP32.
6. Cấu hình ThingsBoard Cloud (Gateway, Device Profiles, Alarms, Rule Chain).
7. Kiến trúc phần mềm đa nền tảng (Monorepo + Shared SDK).
8. Giao diện & tính năng Website quản trị.
9. Giao diện & tính năng Phần mềm Desktop & Mobile App.
10. Kết quả kiểm chứng mô phỏng & đo độ trễ hệ thống.
11. **Live Demo** (5 phút).
12. Tổng kết, hạn chế & hướng phát triển.

---

## 8. Risks, Mitigations & 5-Minute Live Demo Script

### 8.1 Technical Risks & Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| **ThingsBoard Cloud 30-day trial expiry** | Account locks before grading if created too early | Create the ThingsBoard Cloud account within 30 days of defense; export Device Profiles, Rule Chains & Dashboards as JSON so migration to `demo.thingsboard.io` or a fresh trial takes < 10 minutes. |
| **Wokwi `Wokwi-GUEST` Wi-Fi or MQTT latency/drop** | Delayed RPC or momentary disconnect during demo | Keep firmware non-blocking with 5s auto-reconnect; `mqtt.setBufferSize(2048)`; set RPC client timeout to `8000ms`; pre-record a 2-minute HD backup video of the full flow. |
| **Browser CORS blocking ThingsBoard Cloud on Admin Web** | Web login/API calls fail in browser | Use Vite dev proxy locally and `netlify.toml` `/api/*` → `https://thingsboard.cloud/api/:splat` (`200`) in production; use 2s REST polling fallback if WSS is blocked. |
| **Classroom Wi-Fi blocks Expo Go LAN tunnel** | Phone cannot load Expo dev bundle | Run Expo with `npx expo start --tunnel` (works over 4G/5G) AND pre-build an Android `.apk` via EAS Cloud Build as a zero-dependency backup. |
| **ESP32 ADC2 conflict with Wi-Fi** | Analog sensors always read `0` or crash | Already prevented by design: all analog sensors (`LDR`, `MQ-2`, `Flood pot`) are assigned strictly to ADC1 (`GPIO34, 36, 39`). |

### 8.2 5-Minute Live Grading Demo Script
1. **0:00 – 0:45 (Wokwi Boot & Provisioning):** Start the Wokwi ESP32 simulation → show LCD displaying live sensor metrics + `NET:OK` → open ThingsBoard Cloud showing `SmartCity-Gateway-01` online and all 3 logical devices updating live.
2. **0:45 – 1:45 (Local Auto FSM + Threshold Sync via Admin Web):**
   - Lower LDR light slider in Wokwi → streetlight LED turns to 30%; trigger PIR → boosts to 100%.
   - Open **Admin Website** (deployed URL) → show city map with 3 pins & live charts → change `tempAlarmThreshold` in Threshold Config → show Wokwi Serial immediately receiving the Shared Attribute update.
3. **1:45 – 2:45 (Mobile App Field Control):**
   - Open **Mobile App** (Expo Go / APK) → view live parking status (`Trống`) → tap **Mở rào chắn** → Wokwi servo rotates to 90° and LCD updates; slide HC-SR04 distance to 15 cm → parking LED switches Green → Red and Mobile card updates to `Có xe`.
4. **2:45 – 4:00 (Desktop Command Center & Emergency Scenario):**
   - Open **Windows Desktop `.exe`** → slide Wokwi MQ-2 gas/flood sensor past threshold → Wokwi buzzer & red warning LED fire, ThingsBoard raises `CRITICAL` alarm, and alarm appears live in Desktop Console & Admin Web.
   - Click **Tắt còi báo động** and **Mở khẩn cấp rào chắn** on Desktop → Wokwi buzzer silences and servo opens; show timestamped RPC request/response in the Desktop Live Console.
   - Acknowledge & clear the alarm from Admin Web.
5. **4:00 – 5:00 (Offline Failsafe & Wrap-up):** Briefly explain local failsafe (automation continues locally if Wi-Fi drops) and show the submission folder structure (code, Wokwi files, ThingsBoard JSON exports, Word report, slides).

# Phase 1 Setup Guide: ThingsBoard Cloud & Wokwi Hub

Follow these steps to bring up **SmartCity-Gateway-01** on ThingsBoard Cloud and connect your Wokwi ESP32 simulation end-to-end.

---

## 1. Create ThingsBoard Cloud Account & Gateway Device

1. Sign up for a free 30-day account at [thingsboard.cloud](https://thingsboard.cloud) (keep your login email/password handy for Phases 2–5).
2. In the left sidebar, go to **Entities → Devices**.
3. Click **`+` (Add new device) → Add new device**:
   - **Name:** `SmartCity-Gateway-01`
   - **Device profile:** `default`
   - **Check:** **`Is gateway`** ✅ *(critical — enables `v1/gateway/*` auto-provisioning)*
   - Click **Add**.
4. Open `SmartCity-Gateway-01` → click **Copy access token**.
   - *(Optional: save it safely — do not commit real secrets if your repo is public.)*

---

## 2. Configure & Run the Wokwi Simulation

1. Go to [wokwi.com](https://wokwi.com) → **Start a New Project → ESP32**.
2. Replace the contents of the three project tabs with the files from `firmware/smartcity_hub/`:
   - **`sketch.ino`** ← [sketch.ino](../firmware/smartcity_hub/sketch.ino)
   - **`diagram.json`** ← [diagram.json](../firmware/smartcity_hub/diagram.json)
   - **`Library Manager`** *(or `libraries.txt` tab)* ← [libraries.txt](../firmware/smartcity_hub/libraries.txt)
     - Required libraries: `PubSubClient`, `ArduinoJson`, `DHT sensor library`, `Adafruit Unified Sensor`, `ESP32Servo`, `LiquidCrystal I2C`
3. In `sketch.ino`, replace `YOUR_THINGSBOARD_GATEWAY_TOKEN` with the Access Token you copied from `SmartCity-Gateway-01`.
4. Click **Start Simulation** (green Play button).
5. Watch the Serial Monitor — you should see:
   - `[WIFI] Connected! IP=...`
   - `[MQTT] Connected to ThingsBoard Cloud!`
   - `[TELEM] (...) L:... P:... E:...`
   - On the I2C LCD1602, line 2 shows `NET:OK` (switches to `NET:LOC` if offline).

> **Tip:** If you leave `TB_GATEWAY_TOKEN` as `YOUR_THINGSBOARD_GATEWAY_TOKEN`, the firmware intentionally runs in **LOCAL OFFLINE** mode so you can still test all sensors, LEDs, servo, buzzer, and LCD buttons without waiting on MQTT.

---

## 3. Verify the 3 Auto-Provisioned Logical Devices

In ThingsBoard Cloud → **Entities → Devices**, refresh the list. You should now see **3 new devices** created automatically:

| Device Name | Auto-assigned Profile | Expected Live Telemetry Keys |
| --- | --- | --- |
| `Smart-Streetlight-01` | `SmartStreetlight` | `lux`, `motion`, `lampOn`, `brightness`, `mode`, `fsmState` |
| `Smart-Parking-01` | `SmartParking` | `distanceCm`, `occupied`, `gateOpen`, `gateAngle`, `mode`, `fsmState` |
| `Smart-Environment-01` | `SmartEnvironment` | `temperature`, `humidity`, `aqi`, `waterLevelPct`, `alarmActive`, `buzzerMuted`, `lcdPage`, `fsmState` |

Click each device → **Latest telemetry** tab to confirm values update every ~2.5 seconds.

---

## 4. Add Server Attributes (City Map Metadata)

Open each logical device → **Attributes** → select **Server attributes** → click **`+`**, and add the values from [device-config-reference.json](./thingsboard-exports/device-config-reference.json):

| Device | `displayName` | `zone` | `latitude` | `longitude` |
| --- | --- | --- | --- | --- |
| `Smart-Streetlight-01` | `Đèn đường thông minh A1` | `Khu A - Đường chính` | `20.98095` | `105.79615` |
| `Smart-Parking-01` | `Bãi đỗ xe Cổng 1` | `Bãi đỗ xe Cổng 1` | `20.98070` | `105.79645` |
| `Smart-Environment-01` | `Trạm môi trường Trung tâm` | `Trạm quan trắc Trung tâm` | `20.98115` | `105.79665` |

---

## 5. Seed Shared Attributes (Thresholds Synced to ESP32)

Open each device → **Attributes** → select **Shared attributes** → add:

- **`Smart-Streetlight-01`:** `luxThreshold = 400`, `idleBrightness = 30`, `activeBrightness = 100`, `motionHoldSec = 10`
- **`Smart-Parking-01`:** `occupiedDistanceCm = 25`, `gateAutoCloseSec = 5`
- **`Smart-Environment-01`:** `tempAlarmThreshold = 38.0`, `aqiAlarmThreshold = 600`, `floodAlarmThreshold = 75`

As soon as you save, check the Wokwi Serial Monitor — you will see `[CFG] <device>.<key> = <value>` print immediately.

---

## 6. Configure Device Profile Alarm Rules

Go to **Profiles → Device profiles**, open each auto-created profile → **Alarm rules** → **Add alarm rule**:

1. **`SmartStreetlight`**
   - Alarm type: `HIGH_POWER_MANUAL` · Severity: `MINOR`
   - Create condition: `mode == "MANUAL"` AND `brightness == 100` (Duration: `1 minute` for demo)
   - Clear condition: `mode == "AUTO"` OR `brightness < 100`
2. **`SmartParking`**
   - Alarm type: `PARKING_FULL` · Severity: `WARNING`
   - Create condition: `occupied == true`
   - Clear condition: `occupied == false`
3. **`SmartEnvironment`**
   - `HIGH_TEMP` (`MAJOR`): create `temperature > 38`, clear `temperature <= 37`
   - `GAS_AQI_CRITICAL` (`CRITICAL`): create `aqi > 600`, clear `aqi <= 570`
   - `FLOOD_CRITICAL` (`CRITICAL`): create `waterLevelPct > 75`, clear `waterLevelPct <= 70`

*(See exact JSON rule specs in [device-config-reference.json](./thingsboard-exports/device-config-reference.json).)*

---

## 7. Optional: Cross-Subsystem Automation in Root Rule Chain

In **Rule chains → Root Rule Chain**, after the **Device Profile Node** creates a `CRITICAL` alarm on `Smart-Environment-01`:
- Branch **Alarm Created** → **Transform Script** (check `msgType` / alarm type in `FLOOD_CRITICAL` or `GAS_AQI_CRITICAL`) → **RPC Call Request** / **Change Originator** to:
  - `Smart-Streetlight-01`: `{"method": "setLight", "params": {"mode": "MANUAL", "on": true, "brightness": 100}}`
  - `Smart-Parking-01`: `{"method": "setGate", "params": {"mode": "MANUAL", "action": "EMERGENCY_OPEN"}}`

---

## 8. Phase 1 Verification Gate Checklist

Test all items before moving to Phase 2:

- [ ] **Local Auto Streetlight:** Lower LDR slider below `400` lux → yellow LED turns dim (30%); trigger PIR → boosts to 100%.
- [ ] **Local Auto Parking:** Slide HC-SR04 below `25` cm → Green LED OFF, Red LED ON (`occupied: true`). Slide to `80` cm and press blue Gate button → servo rotates to 90° and auto-closes after 5s.
- [ ] **Local Auto Environment:** Slide flood potentiometer past 75% (or MQ-2 high) → red warning LED + buzzer + LCD `!! CANH BAO !!`. Press yellow Mute/Page button → buzzer silences (`ALERT_MUTED`).
- [ ] **LCD Paging:** When normal, press yellow button to cycle Page 0 (Streetlight + `NET:OK`) → Page 1 (Parking) → Page 2 (Environment).
- [ ] **Telemetry Sync:** All 3 devices update in ThingsBoard Cloud within ~3 seconds.
- [ ] **Shared Attribute Push:** Edit `luxThreshold` on ThingsBoard Cloud → Wokwi Serial logs `[CFG] Smart-Streetlight-01.luxThreshold = ...`.
- [ ] **Two-Way RPC Test:** Using ThingsBoard's API/Swagger (`POST /api/rpc/twoway/{deviceId}`) or Phase 2's CLI smoke script, send:
  - `Smart-Streetlight-01`: `{"method": "setLight", "params": {"mode": "MANUAL", "on": true, "brightness": 80}}`
  - `Smart-Parking-01`: `{"method": "setGate", "params": {"mode": "MANUAL", "action": "OPEN"}}`
  - `Smart-Environment-01`: `{"method": "setAlarm", "params": {"action": "TEST"}}`
  - `Smart-Environment-01`: `{"method": "setLcdPage", "params": {"page": 2}}`
  Confirm each returns `{"ok": true, ...}` and physically moves the simulated hardware.

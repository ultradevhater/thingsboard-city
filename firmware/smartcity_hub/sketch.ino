/*
 * Smart City IoT Hub — ThingsBoard MQTT Gateway Firmware (ESP32 / Wokwi)
 * Course : Embedded System Design (CTKT10) - Khoa CNTT - HVKTMM
 * Topic  : Group 3 - Smart City System on ThingsBoard
 *
 * Logical Devices exposed via ThingsBoard MQTT Gateway API:
 *   1. Smart-Streetlight-01 (Profile: SmartStreetlight)
 *   2. Smart-Parking-01     (Profile: SmartParking)
 *   3. Smart-Environment-01 (Profile: SmartEnvironment)
 *
 * Architecture:
 *   - Cooperative non-blocking super-loop driven by millis() (zero delay() in loop()).
 *   - Explicit Finite State Machines (FSM) per subsystem.
 *   - Local failsafe continues operating sensors, actuators & LCD if Wi-Fi/MQTT drops.
 *   - All analog sensors strictly mapped to ADC1 (GPIO34, VP/36, VN/39) for Wi-Fi safety.
 */

#include <Arduino.h>
#include <WiFi.h>
// Set to 1 to enable TLS 1.2/1.3 (MQTTS port 8883) with verified Root CA pinning.
// Kept at 0 by default for fast Wokwi simulation.
#define USE_MQTT_TLS 0
#if USE_MQTT_TLS
#include <WiFiClientSecure.h>
#endif
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <ESP32Servo.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <Preferences.h>
#include <esp_task_wdt.h>
#include <esp_idf_version.h>
#include <time.h>
#include <math.h>
#include <string.h>

// ============================================================================
// 1. NETWORK & THINGSBOARD GATEWAY CONFIGURATION
// ============================================================================
const char* WIFI_SSID         = "Wokwi-GUEST";
const char* WIFI_PASSWORD     = "";
const char* TB_MQTT_HOST      = "mqtt.thingsboard.cloud";
#if USE_MQTT_TLS
const uint16_t TB_MQTT_PORT   = 8883;
constexpr bool TB_MQTT_TLS    = true;
// Verified Root CA for mqtt.thingsboard.cloud:8883
// Sectigo Public Server Authentication Root E46 (ECC P-384, valid until 2046-03-21)
static const char TB_ROOT_CA[] PROGMEM = R"EOF(
-----BEGIN CERTIFICATE-----
MIICOjCCAcGgAwIBAgIQQvLM2htpN0RfFf51KBC49DAKBggqhkjOPQQDAzBfMQswCQYDVQQG
EwJHQjEYMBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTYwNAYDVQQDEy1TZWN0aWdvIFB1Ymxp
YyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gUm9vdCBFNDYwHhcNMjEwMzIyMDAwMDAwWhcNNDYw
MzIxMjM1OTU5WjBfMQswCQYDVQQGEwJHQjEYMBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTYw
NAYDVQQDEy1TZWN0aWdvIFB1YmxpYyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gUm9vdCBFNDYw
djAQBgcqhkjOPQIBBgUrgQQAIgNiAAR2+pmpbiDt+dd34wc7qNs9Xzjoq1WmVk/WSOrsfy2q
w7LFeeyZYX8QeccCWvkEN/U0NSt3zn8gj1KjAIns1aeibVvjS5KToID1AZTc8GgHHs3u/iVS
tSBDHBv+6xnOQ6OjQjBAMB0GA1UdDgQWBBTRItpMWfFLXyY4qp3W7usNw/upYTAOBgNVHQ8B
Af8EBAMCAYYwDwYDVR0TAQH/BAUwAwEB/zAKBggqhkjOPQQDAwNnADBkAjAn7qRaqCG76UeX
lImldCBteU/IvZNeWBj7LRoAasm4PdCkT0RHlAFWovgzJQxC36oCMB3q4S6ILuH5px0CMk7y
n2xVdOOurvulGu7t0vzCAxHrRVxgED1cf5kDW21USAGKcw==
-----END CERTIFICATE-----
)EOF";
#else
const uint16_t TB_MQTT_PORT   = 1883;
constexpr bool TB_MQTT_TLS    = false;
#endif
const char* TB_GATEWAY_TOKEN  = "YOUR_THINGSBOARD_GATEWAY_TOKEN";
const char* TB_TOKEN_DEFAULT  = "YOUR_THINGSBOARD_GATEWAY_TOKEN";
const char* FW_TITLE          = "SmartCity-Hub-ESP32";
const char* FIRMWARE_VERSION  = "1.2.0";
constexpr uint32_t WDT_TIMEOUT_SEC       = 10;
constexpr float    LIGHT_RATED_WATTS     = 60.0f;
constexpr size_t   OFFLINE_BUF_CAP       = 24;
constexpr unsigned long OFFLINE_FLUSH_GAP_MS = 400;
constexpr unsigned long NVS_METRICS_SAVE_MS  = 60000;
constexpr unsigned long OCCUPIED_DEBOUNCE_MS = 1000;
constexpr uint8_t  DHT_FAULT_STREAK      = 3;
constexpr uint8_t  HC_FAULT_STREAK       = 5;
constexpr unsigned long REBOOT_DELAY_MS  = 500;
constexpr time_t   NTP_VALID_EPOCH       = 1704067200; // 2024-01-01T00:00:00Z

const char* DEV_LIGHT         = "Smart-Streetlight-01";
const char* TYPE_LIGHT        = "SmartStreetlight";
const char* DEV_PARKING       = "Smart-Parking-01";
const char* TYPE_PARKING      = "SmartParking";
const char* DEV_ENV           = "Smart-Environment-01";
const char* TYPE_ENV          = "SmartEnvironment";

// ThingsBoard Gateway MQTT Topics
const char* TOPIC_GW_CONNECT  = "v1/gateway/connect";
const char* TOPIC_GW_TELEM    = "v1/gateway/telemetry";
const char* TOPIC_GW_ATTR     = "v1/gateway/attributes";
const char* TOPIC_GW_ATTR_REQ = "v1/gateway/attributes/request";
const char* TOPIC_GW_ATTR_RSP = "v1/gateway/attributes/response";
const char* TOPIC_GW_RPC      = "v1/gateway/rpc";

// ============================================================================
// 2. HARDWARE PINOUT (Matches firmware/smartcity_hub/diagram.json)
// ============================================================================
// Smart Streetlight
constexpr int PIN_LDR          = 34;  // ADC1_CH6 (input-only)
constexpr int PIN_PIR          = 33;  // Digital IN
constexpr int PIN_LAMP_LED     = 25;  // PWM OUT

// Smart Parking
constexpr int PIN_TRIG         = 26;  // Digital OUT
constexpr int PIN_ECHO         = 35;  // Digital IN (input-only)
constexpr int PIN_SERVO        = 18;  // Servo PWM (ESP32Servo Timer 0)
constexpr int PIN_LED_VACANT   = 19;  // Green LED
constexpr int PIN_LED_OCCUPIED = 23;  // Red LED
constexpr int PIN_BTN_GATE     = 13;  // INPUT_PULLUP to GND

// Smart Environment & Safety
constexpr int PIN_DHT          = 4;   // DHT22 data
constexpr int PIN_MQ2          = 36;  // VP - ADC1_CH0 (input-only)
constexpr int PIN_FLOOD        = 39;  // VN - ADC1_CH3 (input-only)
constexpr int PIN_BUZZER       = 27;  // Buzzer tone OUT
constexpr int PIN_LED_WARN     = 14;  // Red Warning LED
constexpr int PIN_LCD_SDA      = 21;  // Hardware I2C SDA
constexpr int PIN_LCD_SCL      = 22;  // Hardware I2C SCL
constexpr int PIN_BTN_ENV      = 16;  // INPUT_PULLUP to GND (Mute / LCD Page)

constexpr uint8_t LCD_ADDR     = 0x27;
constexpr uint8_t LCD_COLS     = 16;
constexpr uint8_t LCD_ROWS     = 2;

// ============================================================================
// 3. TIMING CONSTANTS & HYSTERESIS
// ============================================================================
constexpr unsigned long SENSOR_INTERVAL_MS    = 250;
constexpr unsigned long DHT_INTERVAL_MS       = 2000;
constexpr unsigned long LCD_INTERVAL_MS       = 500;
constexpr unsigned long TELEM_INTERVAL_MS     = 2500;
constexpr unsigned long TELEM_MIN_GAP_MS      = 300;
constexpr unsigned long NET_RETRY_INTERVAL_MS = 5000;
constexpr unsigned long DEBOUNCE_MS           = 50;
constexpr unsigned long BUZZER_TOGGLE_MS      = 500;
constexpr unsigned long ALARM_TEST_MS         = 1500;
constexpr unsigned long PULSE_TIMEOUT_US      = 30000;

constexpr float TEMP_HYSTERESIS_C  = 1.0f;
constexpr int   AQI_HYSTERESIS     = 30;
constexpr int   FLOOD_HYSTERESIS   = 5;

// LDR calibration constants (Wokwi photoresistor-sensor module)
constexpr float LDR_GAMMA = 0.7f;
constexpr float LDR_RL10  = 50.0f; // kOhm at 10 lux

// ============================================================================
// 4. FSM DEFINITIONS & RUNTIME DATA STRUCTURES
// ============================================================================
enum class LightState {
  DAY_OFF,
  NIGHT_IDLE,
  NIGHT_ACTIVE,
  MANUAL_OVERRIDE
};

enum class ParkingState {
  VACANT_CLOSED,
  GATE_OPEN,
  OCCUPIED_CLOSED,
  MANUAL_OVERRIDE,
  EMERGENCY_OPEN
};

enum class EnvState {
  NORMAL,
  ALERT_SOUNDING,
  ALERT_MUTED
};

struct Config {
  // Streetlight shared attributes
  float luxThreshold        = 400.0f;
  int   idleBrightness      = 30;
  int   activeBrightness    = 100;
  int   motionHoldSec       = 10;

  // Parking shared attributes
  float occupiedDistanceCm  = 25.0f;
  int   gateAutoCloseSec    = 5;

  // Environment shared attributes
  float tempAlarmThreshold  = 38.0f;
  int   aqiAlarmThreshold   = 600;
  int   floodAlarmThreshold = 75;
};

struct ButtonState {
  int           pin;
  bool          lastRaw;
  bool          stable;
  unsigned long lastChangeMs;
};

struct StreetlightRuntime {
  LightState    state           = LightState::DAY_OFF;
  bool          autoMode        = true;
  bool          lampOn          = false;
  int           brightness      = 0;
  int           manualTargetPct = 100;
  bool          manualOn        = false;
  float         lux             = 600.0f;
  bool          motion          = false;
  unsigned long lastMotionMs    = 0;
  float         powerWatts      = 0.0f;
  float         energySavedWh   = 0.0f;
  unsigned long lastEnergyMs    = 0;
};

struct ParkingRuntime {
  ParkingState  state              = ParkingState::VACANT_CLOSED;
  bool          autoMode           = true;
  float         distanceCm         = 80.0f;
  bool          occupied           = false;
  bool          gateOpen           = false;
  int           gateAngle          = 0;
  unsigned long gateOpenedMs       = 0;
  bool          sawCarWhileOpen    = false;
  uint32_t      dailyVehicles      = 0;
  uint32_t      avgDwellSec        = 0;
  uint32_t      completedSessions  = 0;
  uint64_t      totalDwellSec      = 0;
  bool          occInitialized     = false;
  bool          rawOccupied        = false;
  unsigned long rawOccupiedSinceMs = 0;
  unsigned long occupiedSinceMs    = 0;
};

struct EnvironmentRuntime {
  EnvState      state            = EnvState::NORMAL;
  float         temperature      = 30.0f;
  float         humidity         = 65.0f;
  int           aqi              = 150;
  int           waterLevelPct    = 20;
  bool          alarmActive      = false;
  bool          buzzerMuted      = false;
  bool          buzzerToneOn     = false;
  unsigned long lastBuzzerFlipMs = 0;
  unsigned long testAlarmUntilMs = 0;
  uint8_t       lcdPage          = 0; // 0: Streetlight, 1: Parking, 2: Environment
  uint8_t       dhtFailCount     = 0;
  uint8_t       hcTimeoutCount   = 0;
  bool          dhtFault         = false;
  bool          ultrasonicFault  = false;
  bool          sensorFault      = false;
  char          faultDetail[24]  = "OK";
};

struct OfflineTelemetryFrame {
  uint64_t      epochMs;
  unsigned long capturedMs;
  // Streetlight
  float         lux;
  bool          motion;
  bool          lampOn;
  uint8_t       brightness;
  bool          lightAuto;
  LightState    lightState;
  float         powerWatts;
  float         energySavedWh;
  // Parking
  float         distanceCm;
  bool          occupied;
  bool          gateOpen;
  int16_t       gateAngle;
  bool          parkAuto;
  ParkingState  parkState;
  uint32_t      dailyVehicles;
  uint32_t      avgDwellSec;
  // Environment
  float         temperature;
  float         humidity;
  int16_t       aqi;
  uint8_t       waterLevelPct;
  bool          alarmActive;
  bool          buzzerMuted;
  uint8_t       lcdPage;
  EnvState      envState;
  int8_t        wifiRssi;
  uint32_t      uptimeSec;
  uint16_t      freeHeapKb;
  uint32_t      mqttReconnects;
  bool          sensorFault;
  char          faultDetail[24];
};

// ============================================================================
// 5. GLOBAL INSTANCES & STATE
// ============================================================================
#if USE_MQTT_TLS
WiFiClientSecure  wifiClient;
#else
WiFiClient        wifiClient;
#endif
PubSubClient      mqtt(wifiClient);
DHT               dht(PIN_DHT, DHT22);
Servo             gateServo;
LiquidCrystal_I2C lcd(LCD_ADDR, LCD_COLS, LCD_ROWS);
Preferences       nvsPrefs;

Config             cfg;
StreetlightRuntime lightSys;
ParkingRuntime     parkSys;
EnvironmentRuntime envSys;

ButtonState btnGate = { PIN_BTN_GATE, HIGH, HIGH, 0 };
ButtonState btnEnv  = { PIN_BTN_ENV,  HIGH, HIGH, 0 };

unsigned long lastSensorMs     = 0;
unsigned long lastDhtMs        = 0;
unsigned long lastLcdMs        = 0;
unsigned long lastTelemMs      = 0;
unsigned long lastWifiRetryMs  = 0;
unsigned long lastMqttRetryMs  = 0;

bool telemetryDirty       = true;
bool offlineNoticeShown   = false;
bool wifiWasConnected     = false;
bool mqttHasConnectedOnce = false;
uint32_t mqttReconnects   = 0;

bool          ntpConfigured        = false;
bool          rebootScheduled      = false;
unsigned long rebootAtMs           = 0;
unsigned long lastMetricsSaveMs    = 0;
float         lastSavedEnergyWh    = 0.0f;
uint32_t      lastSavedDailyVeh    = 0;
uint32_t      lastSavedAvgDwell    = 0;

OfflineTelemetryFrame offlineBuf[OFFLINE_BUF_CAP];
size_t        offlineHead          = 0;
size_t        offlineCount         = 0;
unsigned long lastOfflineCaptureMs = 0;
unsigned long lastOfflineFlushMs   = 0;

// ============================================================================
// 6. HELPERS & STATE NAME FORMATTERS
// ============================================================================
bool isTokenConfigured() {
  return strlen(TB_GATEWAY_TOKEN) > 0 && strcmp(TB_GATEWAY_TOKEN, TB_TOKEN_DEFAULT) != 0;
}

const char* lightStateName(LightState s) {
  switch (s) {
    case LightState::DAY_OFF:         return "DAY_OFF";
    case LightState::NIGHT_IDLE:      return "NIGHT_IDLE";
    case LightState::NIGHT_ACTIVE:    return "NIGHT_ACTIVE";
    case LightState::MANUAL_OVERRIDE: return "MANUAL_OVERRIDE";
  }
  return "UNKNOWN";
}

const char* parkingStateName(ParkingState s) {
  switch (s) {
    case ParkingState::VACANT_CLOSED:   return "VACANT_CLOSED";
    case ParkingState::GATE_OPEN:       return "GATE_OPEN";
    case ParkingState::OCCUPIED_CLOSED: return "OCCUPIED_CLOSED";
    case ParkingState::MANUAL_OVERRIDE: return "MANUAL_OVERRIDE";
    case ParkingState::EMERGENCY_OPEN:  return "EMERGENCY_OPEN";
  }
  return "UNKNOWN";
}

const char* envStateName(EnvState s) {
  switch (s) {
    case EnvState::NORMAL:         return "NORMAL";
    case EnvState::ALERT_SOUNDING: return "ALERT_SOUNDING";
    case EnvState::ALERT_MUTED:    return "ALERT_MUTED";
  }
  return "UNKNOWN";
}

bool readButtonPressEdge(ButtonState& btn, unsigned long now) {
  bool raw = digitalRead(btn.pin);
  if (raw != btn.lastRaw) {
    btn.lastRaw = raw;
    btn.lastChangeMs = now;
  }
  if ((now - btn.lastChangeMs) >= DEBOUNCE_MS && raw != btn.stable) {
    btn.stable = raw;
    if (btn.stable == LOW) {
      return true; // Active-low falling edge (pressed)
    }
  }
  return false;
}

int clampInt(int v, int lo, int hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

float clampFloat(float v, float lo, float hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

void printLcdLine(uint8_t row, const char* text) {
  char buf[LCD_COLS + 1];
  snprintf(buf, sizeof(buf), "%-16.16s", text);
  lcd.setCursor(0, row);
  lcd.print(buf);
}

// ============================================================================
// 7. SENSOR ACQUISITION & FAULT DIAGNOSTICS (NON-BLOCKING)
// ============================================================================
uint64_t getEpochMs() {
  time_t nowSec = time(nullptr);
  if (nowSec >= NTP_VALID_EPOCH) {
    return (uint64_t)nowSec * 1000ULL;
  }
  return 0;
}

void updateFaultSummary() {
  bool prevFault = envSys.sensorFault;
  char prevDetail[24];
  strncpy(prevDetail, envSys.faultDetail, sizeof(prevDetail) - 1);
  prevDetail[sizeof(prevDetail) - 1] = '\0';

  envSys.sensorFault = envSys.dhtFault || envSys.ultrasonicFault;
  if (envSys.dhtFault && envSys.ultrasonicFault) {
    strncpy(envSys.faultDetail, "DHT22+HC-SR04", sizeof(envSys.faultDetail) - 1);
  } else if (envSys.dhtFault) {
    strncpy(envSys.faultDetail, "DHT22", sizeof(envSys.faultDetail) - 1);
  } else if (envSys.ultrasonicFault) {
    strncpy(envSys.faultDetail, "HC-SR04", sizeof(envSys.faultDetail) - 1);
  } else {
    strncpy(envSys.faultDetail, "OK", sizeof(envSys.faultDetail) - 1);
  }
  envSys.faultDetail[sizeof(envSys.faultDetail) - 1] = '\0';

  if (envSys.sensorFault != prevFault || strcmp(envSys.faultDetail, prevDetail) != 0) {
    Serial.printf("[DIAG] Sensor fault state -> %s\n", envSys.faultDetail);
    telemetryDirty = true;
  }
}

float readLux() {
  int raw = analogRead(PIN_LDR);
  if (raw <= 1)    return 10000.0f;
  if (raw >= 4094) return 0.0f;

  float voltage = (raw / 4095.0f) * 3.3f;
  float resistance = 10000.0f * voltage / (3.3f - voltage);
  if (resistance <= 0.1f) return 10000.0f;

  float lux = powf((LDR_RL10 * 1000.0f * powf(10.0f, LDR_GAMMA)) / resistance, 1.0f / LDR_GAMMA);
  return clampFloat(lux, 0.0f, 10000.0f);
}

float readDistanceCm(bool& timedOut) {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);

  unsigned long duration = pulseIn(PIN_ECHO, HIGH, PULSE_TIMEOUT_US);
  if (duration == 0) {
    timedOut = true;
    return 400.0f; // Out of range / echo timeout
  }
  timedOut = false;
  return clampFloat((duration * 0.0343f) / 2.0f, 0.0f, 400.0f);
}

void pollSensors(unsigned long now) {
  if ((now - lastSensorMs) >= SENSOR_INTERVAL_MS) {
    lastSensorMs = now;

    lightSys.lux    = readLux();
    lightSys.motion = (digitalRead(PIN_PIR) == HIGH);
    if (lightSys.motion) {
      lightSys.lastMotionMs = now;
    }

    bool hcTimeout = false;
    parkSys.distanceCm = readDistanceCm(hcTimeout);
    if (hcTimeout) {
      if (envSys.hcTimeoutCount < 255) envSys.hcTimeoutCount++;
    } else {
      envSys.hcTimeoutCount = 0;
    }
    envSys.ultrasonicFault = (envSys.hcTimeoutCount >= HC_FAULT_STREAK);

    int mq2Raw   = analogRead(PIN_MQ2);
    int floodRaw = analogRead(PIN_FLOOD);
    envSys.aqi           = clampInt((int)lroundf((mq2Raw / 4095.0f) * 1000.0f), 0, 1000);
    envSys.waterLevelPct = clampInt((int)lroundf((floodRaw / 4095.0f) * 100.0f), 0, 100);
    updateFaultSummary();
  }

  if ((now - lastDhtMs) >= DHT_INTERVAL_MS) {
    lastDhtMs = now;
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    if (isnan(t) || isnan(h)) {
      if (envSys.dhtFailCount < 255) envSys.dhtFailCount++;
    } else {
      envSys.dhtFailCount = 0;
      envSys.temperature  = t;
      envSys.humidity     = h;
    }
    envSys.dhtFault = (envSys.dhtFailCount >= DHT_FAULT_STREAK);
    updateFaultSummary();
  }
}

// ============================================================================
// 8. SUBSYSTEM FSM UPDATES
// ============================================================================
void updateStreetlight(unsigned long now) {
  LightState prevState   = lightSys.state;
  int        prevBright  = lightSys.brightness;
  bool       prevLampOn  = lightSys.lampOn;

  if (!lightSys.autoMode) {
    lightSys.state      = LightState::MANUAL_OVERRIDE;
    lightSys.lampOn     = lightSys.manualOn && lightSys.manualTargetPct > 0;
    lightSys.brightness = lightSys.lampOn ? lightSys.manualTargetPct : 0;
  } else {
    bool isDark = (lightSys.lux < cfg.luxThreshold);
    unsigned long holdMs = (unsigned long)clampInt(cfg.motionHoldSec, 1, 300) * 1000UL;
    bool motionActive = lightSys.motion ||
                        (lightSys.lastMotionMs > 0 && (now - lightSys.lastMotionMs) < holdMs);

    if (!isDark) {
      lightSys.state      = LightState::DAY_OFF;
      lightSys.lampOn     = false;
      lightSys.brightness = 0;
    } else if (motionActive) {
      lightSys.state      = LightState::NIGHT_ACTIVE;
      lightSys.lampOn     = true;
      lightSys.brightness = clampInt(cfg.activeBrightness, 0, 100);
    } else {
      lightSys.state      = LightState::NIGHT_IDLE;
      lightSys.lampOn     = cfg.idleBrightness > 0;
      lightSys.brightness = clampInt(cfg.idleBrightness, 0, 100);
    }
  }

  int pwm = map(lightSys.brightness, 0, 100, 0, 255);
  analogWrite(PIN_LAMP_LED, pwm);

  // Edge power & dark-hours energy savings KPI (60W luminaire baseline)
  lightSys.powerWatts = LIGHT_RATED_WATTS * (lightSys.brightness / 100.0f);
  if (lightSys.lastEnergyMs > 0) {
    unsigned long dtMs = now - lightSys.lastEnergyMs;
    if (dtMs > 0 && dtMs <= 10000UL && lightSys.lux < cfg.luxThreshold && lightSys.brightness < 100) {
      float savedRatio = (100.0f - (float)lightSys.brightness) / 100.0f;
      lightSys.energySavedWh += LIGHT_RATED_WATTS * savedRatio * ((float)dtMs / 3600000.0f);
    }
  }
  lightSys.lastEnergyMs = now;

  if (lightSys.state != prevState || lightSys.brightness != prevBright || lightSys.lampOn != prevLampOn) {
    telemetryDirty = true;
  }
}

void setGateServo(bool open) {
  parkSys.gateOpen  = open;
  parkSys.gateAngle = open ? 90 : 0;
  gateServo.write(parkSys.gateAngle);
}

void updateParking(unsigned long now) {
  ParkingState prevState    = parkSys.state;
  bool         prevOccupied = parkSys.occupied;
  bool         prevGateOpen = parkSys.gateOpen;

  // Debounce slot occupancy (1s) and compute vehicle & dwell KPIs
  bool nextRawOcc = (parkSys.distanceCm < cfg.occupiedDistanceCm);
  if (!parkSys.occInitialized) {
    parkSys.occInitialized     = true;
    parkSys.rawOccupied        = nextRawOcc;
    parkSys.rawOccupiedSinceMs = now;
    parkSys.occupied           = nextRawOcc;
    parkSys.occupiedSinceMs    = nextRawOcc ? now : 0;
  } else {
    if (nextRawOcc != parkSys.rawOccupied) {
      parkSys.rawOccupied        = nextRawOcc;
      parkSys.rawOccupiedSinceMs = now;
    }
    if (parkSys.rawOccupied != parkSys.occupied && (now - parkSys.rawOccupiedSinceMs) >= OCCUPIED_DEBOUNCE_MS) {
      parkSys.occupied = parkSys.rawOccupied;
      if (parkSys.occupied) {
        parkSys.dailyVehicles++;
        parkSys.occupiedSinceMs = now;
        Serial.printf("[PARKING] Vehicle entered (dailyVehicles=%u)\n", (unsigned)parkSys.dailyVehicles);
      } else if (parkSys.occupiedSinceMs > 0) {
        unsigned long dwellSec = (now - parkSys.occupiedSinceMs) / 1000UL;
        if (dwellSec < 1UL) dwellSec = 1UL;
        parkSys.totalDwellSec += dwellSec;
        parkSys.completedSessions++;
        parkSys.avgDwellSec = (uint32_t)(parkSys.totalDwellSec / parkSys.completedSessions);
        parkSys.occupiedSinceMs = 0;
        Serial.printf("[PARKING] Vehicle exited (dwell=%lus avg=%us)\n", dwellSec, (unsigned)parkSys.avgDwellSec);
      }
    }
  }

  // Update slot status LEDs
  digitalWrite(PIN_LED_VACANT,   parkSys.occupied ? LOW  : HIGH);
  digitalWrite(PIN_LED_OCCUPIED, parkSys.occupied ? HIGH : LOW);

  bool btnPressed = readButtonPressEdge(btnGate, now);
  if (btnPressed) {
    Serial.println("[PARKING] Entry button pressed.");
  }

  if (parkSys.autoMode) {
    switch (parkSys.state) {
      case ParkingState::VACANT_CLOSED:
        setGateServo(false);
        if (parkSys.occupied) {
          parkSys.state = ParkingState::OCCUPIED_CLOSED;
        } else if (btnPressed) {
          setGateServo(true);
          parkSys.gateOpenedMs    = now;
          parkSys.sawCarWhileOpen = false;
          parkSys.state           = ParkingState::GATE_OPEN;
        }
        break;

      case ParkingState::GATE_OPEN: {
        setGateServo(true);
        if (parkSys.occupied) {
          parkSys.sawCarWhileOpen = true;
        }
        unsigned long closeMs = (unsigned long)clampInt(cfg.gateAutoCloseSec, 1, 120) * 1000UL;
        bool timeoutElapsed   = (now - parkSys.gateOpenedMs) >= closeMs;
        bool carEntered       = parkSys.sawCarWhileOpen && parkSys.occupied && ((now - parkSys.gateOpenedMs) >= 1500UL);

        if (timeoutElapsed || carEntered) {
          setGateServo(false);
          parkSys.state = parkSys.occupied ? ParkingState::OCCUPIED_CLOSED : ParkingState::VACANT_CLOSED;
        }
        break;
      }

      case ParkingState::OCCUPIED_CLOSED:
        setGateServo(false);
        if (!parkSys.occupied) {
          parkSys.state = ParkingState::VACANT_CLOSED;
        }
        break;

      case ParkingState::MANUAL_OVERRIDE:
      case ParkingState::EMERGENCY_OPEN:
        parkSys.state = parkSys.occupied ? ParkingState::OCCUPIED_CLOSED : ParkingState::VACANT_CLOSED;
        break;
    }
  } else {
    // MANUAL_OVERRIDE or EMERGENCY_OPEN: keep commanded servo angle
    gateServo.write(parkSys.gateAngle);
    if (btnPressed) {
      // Local button restores manual toggle feedback without overriding emergency lock
      if (parkSys.state == ParkingState::MANUAL_OVERRIDE) {
        setGateServo(!parkSys.gateOpen);
      }
    }
  }

  if (parkSys.state != prevState || parkSys.occupied != prevOccupied || parkSys.gateOpen != prevGateOpen) {
    telemetryDirty = true;
  }
}

void stopBuzzer() {
  if (envSys.buzzerToneOn) {
    noTone(PIN_BUZZER);
    envSys.buzzerToneOn = false;
  }
}

void updateEnvironment(unsigned long now) {
  EnvState prevState = envSys.state;
  bool     prevAlarm = envSys.alarmActive;
  bool     prevMuted = envSys.buzzerMuted;

  bool breach = (envSys.temperature   > cfg.tempAlarmThreshold) ||
                (envSys.aqi           > cfg.aqiAlarmThreshold) ||
                (envSys.waterLevelPct > cfg.floodAlarmThreshold);

  bool recovered = (envSys.temperature   <= (cfg.tempAlarmThreshold - TEMP_HYSTERESIS_C)) &&
                   (envSys.aqi           <= (cfg.aqiAlarmThreshold  - AQI_HYSTERESIS)) &&
                   (envSys.waterLevelPct <= (cfg.floodAlarmThreshold - FLOOD_HYSTERESIS));

  bool testActive = (envSys.testAlarmUntilMs > 0 && now < envSys.testAlarmUntilMs);
  if (envSys.testAlarmUntilMs > 0 && now >= envSys.testAlarmUntilMs) {
    envSys.testAlarmUntilMs = 0;
  }

  // Handle local Mute / LCD Page button
  if (readButtonPressEdge(btnEnv, now)) {
    if (envSys.state == EnvState::ALERT_SOUNDING) {
      envSys.buzzerMuted = true;
      envSys.state       = EnvState::ALERT_MUTED;
      stopBuzzer();
      Serial.println("[ENV] Alarm muted via local button.");
    } else {
      envSys.lcdPage = (envSys.lcdPage + 1) % 3;
      Serial.printf("[LCD] Switched to page %u\n", envSys.lcdPage);
    }
  }

  // FSM transitions
  switch (envSys.state) {
    case EnvState::NORMAL:
      if (breach) {
        envSys.buzzerMuted = false;
        envSys.state       = EnvState::ALERT_SOUNDING;
        Serial.println("[ENV] Threshold breached -> ALERT_SOUNDING");
      }
      break;

    case EnvState::ALERT_SOUNDING:
      if (recovered) {
        envSys.state       = EnvState::NORMAL;
        envSys.buzzerMuted = false;
        Serial.println("[ENV] Values recovered -> NORMAL");
      } else if (envSys.buzzerMuted) {
        envSys.state = EnvState::ALERT_MUTED;
      }
      break;

    case EnvState::ALERT_MUTED:
      if (recovered) {
        envSys.state       = EnvState::NORMAL;
        envSys.buzzerMuted = false;
        Serial.println("[ENV] Values recovered -> NORMAL (mute cleared)");
      } else if (!envSys.buzzerMuted) {
        envSys.state = EnvState::ALERT_SOUNDING;
      }
      break;
  }

  envSys.alarmActive = (envSys.state != EnvState::NORMAL) || testActive;

  // Drive warning LED & pulsing buzzer
  digitalWrite(PIN_LED_WARN, envSys.alarmActive ? HIGH : LOW);

  bool shouldSound = (envSys.state == EnvState::ALERT_SOUNDING && !envSys.buzzerMuted) || testActive;
  if (shouldSound) {
    if ((now - envSys.lastBuzzerFlipMs) >= BUZZER_TOGGLE_MS) {
      envSys.lastBuzzerFlipMs = now;
      envSys.buzzerToneOn     = !envSys.buzzerToneOn;
      if (envSys.buzzerToneOn) {
        tone(PIN_BUZZER, 2000);
      } else {
        noTone(PIN_BUZZER);
      }
    }
  } else {
    stopBuzzer();
  }

  if (envSys.state != prevState || envSys.alarmActive != prevAlarm || envSys.buzzerMuted != prevMuted) {
    telemetryDirty = true;
  }
}

// ============================================================================
// 9. LCD STATUS DISPLAY (FLICKER-FREE, NO lcd.clear())
// ============================================================================
void updateLcd(unsigned long now) {
  if ((now - lastLcdMs) < LCD_INTERVAL_MS) return;
  lastLcdMs = now;

  char line0[LCD_COLS + 1];
  char line1[LCD_COLS + 1];

  const char* netTag = mqtt.connected() ? "NET:OK" : "NET:LOC";

  if (envSys.lcdPage == 0) {
    snprintf(line0, sizeof(line0), "L:%4.0flx B:%3d%%", lightSys.lux, lightSys.brightness);
    snprintf(line1, sizeof(line1), "M:%-4s  %-7s", lightSys.autoMode ? "AUTO" : "MAN", netTag);
  } else if (envSys.lcdPage == 1) {
    snprintf(line0, sizeof(line0), "P:%-5s %3.0fcm", parkSys.occupied ? "CO XE" : "TRONG", parkSys.distanceCm);
    snprintf(line1, sizeof(line1), "G:%-4s M:%-4s", parkSys.gateOpen ? "MO" : "DONG", parkSys.autoMode ? "AUTO" : "MAN");
  } else {
    snprintf(line0, sizeof(line0), "T:%4.1fC H:%3.0f%%", envSys.temperature, envSys.humidity);
    snprintf(line1, sizeof(line1), "AQI:%3d FLD:%2d%%", envSys.aqi, envSys.waterLevelPct);
  }

  if (envSys.alarmActive) {
    snprintf(line0, sizeof(line0), "!! CANH BAO !!");
  } else if (envSys.sensorFault && envSys.lcdPage == 2) {
    snprintf(line0, sizeof(line0), "ERR:%-12.12s", envSys.faultDetail);
  }

  printLcdLine(0, line0);
  printLcdLine(1, line1);
}

// ============================================================================
// 10. THINGSBOARD MQTT GATEWAY COMMUNICATION
// ============================================================================
void populateLightTelemetry(JsonObject obj) {
  obj["lux"]           = roundf(lightSys.lux * 10.0f) / 10.0f;
  obj["motion"]        = lightSys.motion;
  obj["lampOn"]        = lightSys.lampOn;
  obj["brightness"]    = lightSys.brightness;
  obj["mode"]          = lightSys.autoMode ? "AUTO" : "MANUAL";
  obj["fsmState"]      = lightStateName(lightSys.state);
  obj["powerWatts"]    = roundf(lightSys.powerWatts * 10.0f) / 10.0f;
  obj["energySavedWh"] = roundf(lightSys.energySavedWh * 100.0f) / 100.0f;
}

void populateParkingTelemetry(JsonObject obj) {
  obj["distanceCm"]    = roundf(parkSys.distanceCm * 10.0f) / 10.0f;
  obj["occupied"]      = parkSys.occupied;
  obj["gateOpen"]      = parkSys.gateOpen;
  obj["gateAngle"]     = parkSys.gateAngle;
  obj["mode"]          = parkSys.autoMode ? "AUTO" : "MANUAL";
  obj["fsmState"]      = parkingStateName(parkSys.state);
  obj["dailyVehicles"] = parkSys.dailyVehicles;
  obj["avgDwellSec"]   = parkSys.avgDwellSec;
}

void populateEnvTelemetry(JsonObject obj) {
  obj["temperature"]    = roundf(envSys.temperature * 10.0f) / 10.0f;
  obj["humidity"]       = roundf(envSys.humidity * 10.0f) / 10.0f;
  obj["aqi"]            = envSys.aqi;
  obj["waterLevelPct"]  = envSys.waterLevelPct;
  obj["alarmActive"]    = envSys.alarmActive;
  obj["buzzerMuted"]    = envSys.buzzerMuted;
  obj["lcdPage"]        = envSys.lcdPage;
  obj["fsmState"]       = envStateName(envSys.state);
  obj["wifiRssi"]       = (WiFi.status() == WL_CONNECTED) ? WiFi.RSSI() : 0;
  obj["uptimeSec"]      = (uint32_t)(millis() / 1000UL);
  obj["freeHeapKb"]     = (uint32_t)(ESP.getFreeHeap() / 1024UL);
  obj["mqttReconnects"] = mqttReconnects;
  obj["bufferedCount"]  = (uint32_t)offlineCount;
  obj["sensorFault"]    = envSys.sensorFault;
  obj["faultDetail"]    = envSys.faultDetail;
}

void populateFrameObjects(const OfflineTelemetryFrame& f, JsonObject lObj, JsonObject pObj, JsonObject eObj) {
  lObj["lux"]           = roundf(f.lux * 10.0f) / 10.0f;
  lObj["motion"]        = f.motion;
  lObj["lampOn"]        = f.lampOn;
  lObj["brightness"]    = f.brightness;
  lObj["mode"]          = f.lightAuto ? "AUTO" : "MANUAL";
  lObj["fsmState"]      = lightStateName(f.lightState);
  lObj["powerWatts"]    = roundf(f.powerWatts * 10.0f) / 10.0f;
  lObj["energySavedWh"] = roundf(f.energySavedWh * 100.0f) / 100.0f;

  pObj["distanceCm"]    = roundf(f.distanceCm * 10.0f) / 10.0f;
  pObj["occupied"]      = f.occupied;
  pObj["gateOpen"]      = f.gateOpen;
  pObj["gateAngle"]     = f.gateAngle;
  pObj["mode"]          = f.parkAuto ? "AUTO" : "MANUAL";
  pObj["fsmState"]      = parkingStateName(f.parkState);
  pObj["dailyVehicles"] = f.dailyVehicles;
  pObj["avgDwellSec"]   = f.avgDwellSec;

  eObj["temperature"]    = roundf(f.temperature * 10.0f) / 10.0f;
  eObj["humidity"]       = roundf(f.humidity * 10.0f) / 10.0f;
  eObj["aqi"]            = f.aqi;
  eObj["waterLevelPct"]  = f.waterLevelPct;
  eObj["alarmActive"]    = f.alarmActive;
  eObj["buzzerMuted"]    = f.buzzerMuted;
  eObj["lcdPage"]        = f.lcdPage;
  eObj["fsmState"]       = envStateName(f.envState);
  eObj["wifiRssi"]       = f.wifiRssi;
  eObj["uptimeSec"]      = f.uptimeSec;
  eObj["freeHeapKb"]     = f.freeHeapKb;
  eObj["mqttReconnects"] = f.mqttReconnects;
  eObj["bufferedCount"]  = (uint32_t)offlineCount;
  eObj["sensorFault"]    = f.sensorFault;
  eObj["faultDetail"]    = f.faultDetail;
}

void enqueueOfflineFrame(unsigned long now) {
  OfflineTelemetryFrame f;
  f.epochMs        = getEpochMs();
  f.capturedMs     = now;
  f.lux            = lightSys.lux;
  f.motion         = lightSys.motion;
  f.lampOn         = lightSys.lampOn;
  f.brightness     = (uint8_t)clampInt(lightSys.brightness, 0, 100);
  f.lightAuto      = lightSys.autoMode;
  f.lightState     = lightSys.state;
  f.powerWatts     = lightSys.powerWatts;
  f.energySavedWh  = lightSys.energySavedWh;

  f.distanceCm     = parkSys.distanceCm;
  f.occupied       = parkSys.occupied;
  f.gateOpen       = parkSys.gateOpen;
  f.gateAngle      = (int16_t)parkSys.gateAngle;
  f.parkAuto       = parkSys.autoMode;
  f.parkState      = parkSys.state;
  f.dailyVehicles  = parkSys.dailyVehicles;
  f.avgDwellSec    = parkSys.avgDwellSec;

  f.temperature    = envSys.temperature;
  f.humidity       = envSys.humidity;
  f.aqi            = (int16_t)clampInt(envSys.aqi, 0, 1000);
  f.waterLevelPct  = (uint8_t)clampInt(envSys.waterLevelPct, 0, 100);
  f.alarmActive    = envSys.alarmActive;
  f.buzzerMuted    = envSys.buzzerMuted;
  f.lcdPage        = envSys.lcdPage;
  f.envState       = envSys.state;
  f.wifiRssi       = (WiFi.status() == WL_CONNECTED) ? (int8_t)WiFi.RSSI() : 0;
  f.uptimeSec      = (uint32_t)(now / 1000UL);
  f.freeHeapKb     = (uint16_t)(ESP.getFreeHeap() / 1024UL);
  f.mqttReconnects = mqttReconnects;
  f.sensorFault    = envSys.sensorFault;
  strncpy(f.faultDetail, envSys.faultDetail, sizeof(f.faultDetail) - 1);
  f.faultDetail[sizeof(f.faultDetail) - 1] = '\0';

  size_t writeIdx = (offlineHead + offlineCount) % OFFLINE_BUF_CAP;
  offlineBuf[writeIdx] = f;
  if (offlineCount < OFFLINE_BUF_CAP) {
    offlineCount++;
  } else {
    offlineHead = (offlineHead + 1) % OFFLINE_BUF_CAP; // Overwrite oldest
  }
  Serial.printf("[BUF] Offline snapshot queued (%u/%u)\n", (unsigned)offlineCount, (unsigned)OFFLINE_BUF_CAP);
}

void flushOneOfflineFrame(unsigned long now) {
  if (!mqtt.connected() || offlineCount == 0) return;
  if ((now - lastOfflineFlushMs) < OFFLINE_FLUSH_GAP_MS) return;

  const OfflineTelemetryFrame& f = offlineBuf[offlineHead];
  uint64_t ts = f.epochMs;
  if (ts == 0) {
    uint64_t nowEpoch = getEpochMs();
    if (nowEpoch > 0) {
      unsigned long ageMs = now - f.capturedMs;
      ts = (nowEpoch > ageMs) ? (nowEpoch - ageMs) : 0;
    }
  }

  JsonDocument doc;
  JsonObject lObj, pObj, eObj;
  if (ts > 0) {
    JsonObject lWrap = doc[DEV_LIGHT].to<JsonArray>().add<JsonObject>();
    lWrap["ts"] = ts;
    lObj = lWrap["values"].to<JsonObject>();

    JsonObject pWrap = doc[DEV_PARKING].to<JsonArray>().add<JsonObject>();
    pWrap["ts"] = ts;
    pObj = pWrap["values"].to<JsonObject>();

    JsonObject eWrap = doc[DEV_ENV].to<JsonArray>().add<JsonObject>();
    eWrap["ts"] = ts;
    eObj = eWrap["values"].to<JsonObject>();
  } else {
    lObj = doc[DEV_LIGHT].to<JsonArray>().add<JsonObject>();
    pObj = doc[DEV_PARKING].to<JsonArray>().add<JsonObject>();
    eObj = doc[DEV_ENV].to<JsonArray>().add<JsonObject>();
  }

  populateFrameObjects(f, lObj, pObj, eObj);
  eObj["bufferedCount"] = (uint32_t)(offlineCount > 0 ? offlineCount - 1 : 0);

  char payload[2048];
  size_t len = serializeJson(doc, payload, sizeof(payload));
  if (mqtt.publish(TOPIC_GW_TELEM, payload, len)) {
    offlineHead = (offlineHead + 1) % OFFLINE_BUF_CAP;
    offlineCount--;
    lastOfflineFlushMs = now;
    Serial.printf("[BUF] Flushed 1 frame (ts=%s, remaining=%u)\n",
                  ts > 0 ? "NTP" : "flat",
                  (unsigned)offlineCount);
  } else {
    lastOfflineFlushMs = now;
    Serial.println("[BUF] Flush publish failed; will retry.");
  }
}

// ============================================================================
// NVS FLASH PERSISTENCE (ESP32 Preferences)
// ============================================================================
void loadConfigFromNvs() {
  if (!nvsPrefs.begin("smartcity", true)) {
    Serial.println("[NVS] No saved namespace yet; using default thresholds.");
    return;
  }
  cfg.luxThreshold        = clampFloat(nvsPrefs.getFloat("luxThr",    cfg.luxThreshold),        0.0f, 10000.0f);
  cfg.idleBrightness      = clampInt(  nvsPrefs.getInt("idlePct",     cfg.idleBrightness),      0, 100);
  cfg.activeBrightness    = clampInt(  nvsPrefs.getInt("activePct",   cfg.activeBrightness),    0, 100);
  cfg.motionHoldSec       = clampInt(  nvsPrefs.getInt("holdSec",     cfg.motionHoldSec),       1, 300);
  cfg.occupiedDistanceCm  = clampFloat(nvsPrefs.getFloat("occDist",   cfg.occupiedDistanceCm),  2.0f, 200.0f);
  cfg.gateAutoCloseSec    = clampInt(  nvsPrefs.getInt("gateSec",     cfg.gateAutoCloseSec),    1, 120);
  cfg.tempAlarmThreshold  = clampFloat(nvsPrefs.getFloat("tempThr",   cfg.tempAlarmThreshold), -20.0f, 80.0f);
  cfg.aqiAlarmThreshold   = clampInt(  nvsPrefs.getInt("aqiThr",      cfg.aqiAlarmThreshold),   50, 1000);
  cfg.floodAlarmThreshold = clampInt(  nvsPrefs.getInt("floodThr",    cfg.floodAlarmThreshold), 5, 100);

  float savedWh = nvsPrefs.getFloat("energyWh", 0.0f);
  if (isfinite(savedWh) && savedWh >= 0.0f) {
    lightSys.energySavedWh = savedWh;
  }
  parkSys.dailyVehicles = nvsPrefs.getUInt("dailyVeh", 0);
  parkSys.avgDwellSec   = nvsPrefs.getUInt("avgDwell", 0);
  if (parkSys.avgDwellSec > 0) {
    parkSys.completedSessions = 1;
    parkSys.totalDwellSec     = parkSys.avgDwellSec;
  }
  lastSavedEnergyWh = lightSys.energySavedWh;
  lastSavedDailyVeh = parkSys.dailyVehicles;
  lastSavedAvgDwell = parkSys.avgDwellSec;

  nvsPrefs.end();
  Serial.printf("[NVS] Loaded thresholds (lux=%.1f temp=%.1f aqi=%d flood=%d%%) & KPIs (saved=%.2fWh veh=%u avgDwell=%us)\n",
                cfg.luxThreshold, cfg.tempAlarmThreshold, cfg.aqiAlarmThreshold, cfg.floodAlarmThreshold,
                lightSys.energySavedWh, (unsigned)parkSys.dailyVehicles, (unsigned)parkSys.avgDwellSec);
}

void saveMetricsToNvs(bool force) {
  bool changed = (fabsf(lightSys.energySavedWh - lastSavedEnergyWh) >= 0.01f) ||
                 (parkSys.dailyVehicles != lastSavedDailyVeh) ||
                 (parkSys.avgDwellSec != lastSavedAvgDwell);
  if (!force && !changed) return;
  if (!nvsPrefs.begin("smartcity", false)) return;
  nvsPrefs.putFloat("energyWh", lightSys.energySavedWh);
  nvsPrefs.putUInt("dailyVeh",  parkSys.dailyVehicles);
  nvsPrefs.putUInt("avgDwell",  parkSys.avgDwellSec);
  nvsPrefs.end();
  lastSavedEnergyWh = lightSys.energySavedWh;
  lastSavedDailyVeh = parkSys.dailyVehicles;
  lastSavedAvgDwell = parkSys.avgDwellSec;
  Serial.printf("[NVS] Saved KPIs (saved=%.2fWh veh=%u avgDwell=%us%s)\n",
                lightSys.energySavedWh, (unsigned)parkSys.dailyVehicles, (unsigned)parkSys.avgDwellSec,
                force ? " [forced]" : "");
}

void saveConfigKeyFloat(const char* nvsKey, float val) {
  if (!nvsPrefs.begin("smartcity", false)) return;
  nvsPrefs.putFloat(nvsKey, val);
  nvsPrefs.end();
  Serial.printf("[NVS] Saved %s=%.1f to flash.\n", nvsKey, val);
}

void saveConfigKeyInt(const char* nvsKey, int val) {
  if (!nvsPrefs.begin("smartcity", false)) return;
  nvsPrefs.putInt(nvsKey, val);
  nvsPrefs.end();
  Serial.printf("[NVS] Saved %s=%d to flash.\n", nvsKey, val);
}

void publishGatewayConnect(const char* device, const char* type) {
  JsonDocument doc;
  doc["device"] = device;
  doc["type"]   = type;
  char payload[160];
  serializeJson(doc, payload, sizeof(payload));
  mqtt.publish(TOPIC_GW_CONNECT, payload);
}

void requestSharedAttribute(int reqId, const char* device, const char* key) {
  JsonDocument doc;
  doc["id"]     = reqId;
  doc["device"] = device;
  doc["client"] = false;
  doc["key"]    = key;
  char payload[192];
  serializeJson(doc, payload, sizeof(payload));
  mqtt.publish(TOPIC_GW_ATTR_REQ, payload);
}

void publishInitialClientAttributes() {
  JsonDocument doc;
  JsonObject l = doc[DEV_LIGHT].to<JsonObject>();
  l["firmwareVersion"] = FIRMWARE_VERSION;
  l["fw_version"]      = FIRMWARE_VERSION;
  l["mode"]            = lightSys.autoMode ? "AUTO" : "MANUAL";

  JsonObject p = doc[DEV_PARKING].to<JsonObject>();
  p["firmwareVersion"] = FIRMWARE_VERSION;
  p["fw_version"]      = FIRMWARE_VERSION;
  p["mode"]            = parkSys.autoMode ? "AUTO" : "MANUAL";

  JsonObject e = doc[DEV_ENV].to<JsonObject>();
  e["firmwareVersion"] = FIRMWARE_VERSION;
  e["fw_title"]        = FW_TITLE;
  e["fw_version"]      = FIRMWARE_VERSION;
  e["fw_state"]        = "UPDATED";
  e["state"]           = envStateName(envSys.state);
  e["nvsPersisted"]    = true;
  e["watchdogSec"]     = WDT_TIMEOUT_SEC;
  e["mqttTls"]         = TB_MQTT_TLS;
  e["mqttPort"]        = TB_MQTT_PORT;

  char payload[768];
  serializeJson(doc, payload, sizeof(payload));
  mqtt.publish(TOPIC_GW_ATTR, payload);
}

void applySharedAttributeKey(const char* device, const char* key, JsonVariantConst val) {
  if (val.isNull()) return;

  if (strcmp(device, DEV_LIGHT) == 0) {
    if (strcmp(key, "luxThreshold") == 0) {
      float next = clampFloat(val.as<float>(), 0.0f, 10000.0f);
      if (fabsf(next - cfg.luxThreshold) > 0.001f) {
        cfg.luxThreshold = next;
        saveConfigKeyFloat("luxThr", next);
      }
      Serial.printf("[CFG] %s.%s = %.1f\n", device, key, cfg.luxThreshold);
    } else if (strcmp(key, "idleBrightness") == 0) {
      int next = clampInt(val.as<int>(), 0, 100);
      if (next != cfg.idleBrightness) {
        cfg.idleBrightness = next;
        saveConfigKeyInt("idlePct", next);
      }
      Serial.printf("[CFG] %s.%s = %d\n", device, key, cfg.idleBrightness);
    } else if (strcmp(key, "activeBrightness") == 0) {
      int next = clampInt(val.as<int>(), 0, 100);
      if (next != cfg.activeBrightness) {
        cfg.activeBrightness = next;
        saveConfigKeyInt("activePct", next);
      }
      Serial.printf("[CFG] %s.%s = %d\n", device, key, cfg.activeBrightness);
    } else if (strcmp(key, "motionHoldSec") == 0) {
      int next = clampInt(val.as<int>(), 1, 300);
      if (next != cfg.motionHoldSec) {
        cfg.motionHoldSec = next;
        saveConfigKeyInt("holdSec", next);
      }
      Serial.printf("[CFG] %s.%s = %d\n", device, key, cfg.motionHoldSec);
    }
  } else if (strcmp(device, DEV_PARKING) == 0) {
    if (strcmp(key, "occupiedDistanceCm") == 0) {
      float next = clampFloat(val.as<float>(), 2.0f, 200.0f);
      if (fabsf(next - cfg.occupiedDistanceCm) > 0.001f) {
        cfg.occupiedDistanceCm = next;
        saveConfigKeyFloat("occDist", next);
      }
      Serial.printf("[CFG] %s.%s = %.1f\n", device, key, cfg.occupiedDistanceCm);
    } else if (strcmp(key, "gateAutoCloseSec") == 0) {
      int next = clampInt(val.as<int>(), 1, 120);
      if (next != cfg.gateAutoCloseSec) {
        cfg.gateAutoCloseSec = next;
        saveConfigKeyInt("gateSec", next);
      }
      Serial.printf("[CFG] %s.%s = %d\n", device, key, cfg.gateAutoCloseSec);
    }
  } else if (strcmp(device, DEV_ENV) == 0) {
    if (strcmp(key, "tempAlarmThreshold") == 0) {
      float next = clampFloat(val.as<float>(), -20.0f, 80.0f);
      if (fabsf(next - cfg.tempAlarmThreshold) > 0.001f) {
        cfg.tempAlarmThreshold = next;
        saveConfigKeyFloat("tempThr", next);
      }
      Serial.printf("[CFG] %s.%s = %.1f\n", device, key, cfg.tempAlarmThreshold);
    } else if (strcmp(key, "aqiAlarmThreshold") == 0) {
      int next = clampInt(val.as<int>(), 50, 1000);
      if (next != cfg.aqiAlarmThreshold) {
        cfg.aqiAlarmThreshold = next;
        saveConfigKeyInt("aqiThr", next);
      }
      Serial.printf("[CFG] %s.%s = %d\n", device, key, cfg.aqiAlarmThreshold);
    } else if (strcmp(key, "floodAlarmThreshold") == 0) {
      int next = clampInt(val.as<int>(), 5, 100);
      if (next != cfg.floodAlarmThreshold) {
        cfg.floodAlarmThreshold = next;
        saveConfigKeyInt("floodThr", next);
      }
      Serial.printf("[CFG] %s.%s = %d\n", device, key, cfg.floodAlarmThreshold);
    }
  }
  telemetryDirty = true;
}

void handleSharedAttributesUpdate(JsonDocument& doc) {
  const char* device = doc["device"] | "";
  if (strlen(device) == 0) return;

  JsonObjectConst data = doc["data"].as<JsonObjectConst>();
  if (data.isNull()) return;

  for (JsonPairConst kv : data) {
    applySharedAttributeKey(device, kv.key().c_str(), kv.value());
  }
}

void handleSharedAttributeResponse(JsonDocument& doc) {
  int         id     = doc["id"] | 0;
  const char* device = doc["device"] | "";
  JsonVariantConst val = doc["value"];
  if (val.isNull() || strlen(device) == 0) return;

  switch (id) {
    case 1: applySharedAttributeKey(device, "luxThreshold", val);        break;
    case 2: applySharedAttributeKey(device, "idleBrightness", val);      break;
    case 3: applySharedAttributeKey(device, "activeBrightness", val);    break;
    case 4: applySharedAttributeKey(device, "motionHoldSec", val);       break;
    case 5: applySharedAttributeKey(device, "occupiedDistanceCm", val);  break;
    case 6: applySharedAttributeKey(device, "gateAutoCloseSec", val);    break;
    case 7: applySharedAttributeKey(device, "tempAlarmThreshold", val);  break;
    case 8: applySharedAttributeKey(device, "aqiAlarmThreshold", val);   break;
    case 9: applySharedAttributeKey(device, "floodAlarmThreshold", val); break;
    default: break;
  }
}

void sendRpcResponse(const char* device, int rpcId, JsonDocument& dataDoc) {
  JsonDocument resp;
  resp["device"] = device;
  resp["id"]     = rpcId;
  resp["data"]   = dataDoc.as<JsonVariantConst>();

  char payload[768];
  serializeJson(resp, payload, sizeof(payload));
  mqtt.publish(TOPIC_GW_RPC, payload);
  Serial.printf("[RPC TX] %s\n", payload);
}

void handleRpcCommand(JsonDocument& doc) {
  const char*      device = doc["device"] | "";
  JsonObjectConst  rpcObj = doc["data"].as<JsonObjectConst>();
  if (strlen(device) == 0 || rpcObj.isNull()) return;

  int              rpcId  = rpcObj["id"] | 0;
  const char*      method = rpcObj["method"] | "";
  JsonVariantConst params = rpcObj["params"];

  Serial.printf("[RPC RX] device=%s id=%d method=%s\n", device, rpcId, method);

  JsonDocument out;
  out["ok"] = false;

  if (strcmp(method, "getDiagnostics") == 0) {
    out["ok"]              = true;
    out["firmwareVersion"] = FIRMWARE_VERSION;
    out["fwTitle"]         = FW_TITLE;
    out["uptimeSec"]       = (uint32_t)(millis() / 1000UL);
    out["wifiRssi"]        = (WiFi.status() == WL_CONNECTED) ? WiFi.RSSI() : 0;
    out["freeHeapKb"]      = (uint32_t)(ESP.getFreeHeap() / 1024UL);
    out["mqttReconnects"]  = mqttReconnects;
    out["nvsPersisted"]    = true;
    out["watchdogSec"]     = WDT_TIMEOUT_SEC;
    out["mqttTls"]         = TB_MQTT_TLS;
    out["mqttPort"]        = TB_MQTT_PORT;
    out["ntpSynced"]       = (getEpochMs() > 0);
    out["bufferedCount"]   = (uint32_t)offlineCount;
    out["sensorFault"]     = envSys.sensorFault;
    out["faultDetail"]     = envSys.faultDetail;
    out["energySavedWh"]   = roundf(lightSys.energySavedWh * 100.0f) / 100.0f;
    out["dailyVehicles"]   = parkSys.dailyVehicles;
    out["avgDwellSec"]     = parkSys.avgDwellSec;
    sendRpcResponse(device, rpcId, out);
    return;
  }

  if (strcmp(method, "rebootDevice") == 0) {
    bool confirmed = params["confirm"].is<bool>() && params["confirm"].as<bool>();
    if (!confirmed) {
      out["ok"]    = false;
      out["error"] = "Confirmation required (confirm: true)";
      sendRpcResponse(device, rpcId, out);
      return;
    }
    saveMetricsToNvs(true);
    out["ok"]        = true;
    out["rebooting"] = true;
    out["delayMs"]   = REBOOT_DELAY_MS;
    sendRpcResponse(device, rpcId, out);
    rebootScheduled = true;
    rebootAtMs      = millis() + REBOOT_DELAY_MS;
    Serial.printf("[SYS] Reboot scheduled in %lums via RPC.\n", REBOOT_DELAY_MS);
    return;
  }

  if (strcmp(method, "getState") == 0) {
    out["ok"] = true;
    if (strcmp(device, DEV_LIGHT) == 0) {
      populateLightTelemetry(out.to<JsonObject>());
      out["ok"] = true;
    } else if (strcmp(device, DEV_PARKING) == 0) {
      populateParkingTelemetry(out.to<JsonObject>());
      out["ok"] = true;
    } else if (strcmp(device, DEV_ENV) == 0) {
      populateEnvTelemetry(out.to<JsonObject>());
      out["ok"] = true;
    } else {
      out["ok"]    = false;
      out["error"] = "Unknown device";
    }
    sendRpcResponse(device, rpcId, out);
    return;
  }

  // ---- Streetlight RPC: setLight ----
  if (strcmp(device, DEV_LIGHT) == 0 && strcmp(method, "setLight") == 0) {
    const char* modeStr = params["mode"] | "";
    if (strcmp(modeStr, "AUTO") == 0) {
      lightSys.autoMode = true;
    } else if (strcmp(modeStr, "MANUAL") == 0) {
      lightSys.autoMode = false;
    }

    if (!params["brightness"].isNull()) {
      lightSys.manualTargetPct = clampInt(params["brightness"].as<int>(), 0, 100);
    }
    if (!params["on"].isNull()) {
      lightSys.manualOn = params["on"].as<bool>();
      if (params["mode"].isNull()) {
        lightSys.autoMode = false;
      }
    }

    updateStreetlight(millis());
    out["ok"]         = true;
    out["mode"]       = lightSys.autoMode ? "AUTO" : "MANUAL";
    out["lampOn"]     = lightSys.lampOn;
    out["brightness"] = lightSys.brightness;
    telemetryDirty    = true;
    sendRpcResponse(device, rpcId, out);
    return;
  }

  // ---- Parking RPC: setGate ----
  if (strcmp(device, DEV_PARKING) == 0 && strcmp(method, "setGate") == 0) {
    const char* modeStr = params["mode"] | "";
    const char* action  = params["action"] | "";

    if (strcmp(modeStr, "AUTO") == 0) {
      parkSys.autoMode = true;
      parkSys.state    = parkSys.occupied ? ParkingState::OCCUPIED_CLOSED : ParkingState::VACANT_CLOSED;
    } else if (strcmp(modeStr, "MANUAL") == 0) {
      parkSys.autoMode = false;
      parkSys.state    = ParkingState::MANUAL_OVERRIDE;
    }

    if (strcmp(action, "OPEN") == 0) {
      parkSys.autoMode = false;
      parkSys.state    = ParkingState::MANUAL_OVERRIDE;
      setGateServo(true);
    } else if (strcmp(action, "CLOSE") == 0) {
      parkSys.autoMode = false;
      parkSys.state    = ParkingState::MANUAL_OVERRIDE;
      setGateServo(false);
    } else if (strcmp(action, "EMERGENCY_OPEN") == 0) {
      parkSys.autoMode = false;
      parkSys.state    = ParkingState::EMERGENCY_OPEN;
      setGateServo(true);
    }

    out["ok"]        = true;
    out["mode"]      = parkSys.autoMode ? "AUTO" : "MANUAL";
    out["gateOpen"]  = parkSys.gateOpen;
    out["gateAngle"] = parkSys.gateAngle;
    out["fsmState"]  = parkingStateName(parkSys.state);
    telemetryDirty   = true;
    sendRpcResponse(device, rpcId, out);
    return;
  }

  // ---- Environment RPC: setAlarm ----
  if (strcmp(device, DEV_ENV) == 0 && strcmp(method, "setAlarm") == 0) {
    const char* action = params["action"] | "";
    if (strcmp(action, "MUTE") == 0) {
      envSys.buzzerMuted = true;
      if (envSys.state == EnvState::ALERT_SOUNDING) {
        envSys.state = EnvState::ALERT_MUTED;
      }
      envSys.testAlarmUntilMs = 0;
      stopBuzzer();
    } else if (strcmp(action, "UNMUTE") == 0) {
      envSys.buzzerMuted = false;
      if (envSys.state == EnvState::ALERT_MUTED) {
        envSys.state = EnvState::ALERT_SOUNDING;
      }
    } else if (strcmp(action, "TEST") == 0) {
      envSys.buzzerMuted      = false;
      envSys.testAlarmUntilMs = millis() + ALARM_TEST_MS;
    } else {
      out["error"] = "Invalid action (use MUTE, UNMUTE, or TEST)";
      sendRpcResponse(device, rpcId, out);
      return;
    }

    updateEnvironment(millis());
    out["ok"]          = true;
    out["alarmActive"] = envSys.alarmActive;
    out["buzzerMuted"] = envSys.buzzerMuted;
    telemetryDirty     = true;
    sendRpcResponse(device, rpcId, out);
    return;
  }

  // ---- Environment RPC: setLcdPage ----
  if (strcmp(device, DEV_ENV) == 0 && strcmp(method, "setLcdPage") == 0) {
    JsonVariantConst pageVar = params["page"];
    if (pageVar.is<const char*>() && strcmp(pageVar.as<const char*>(), "NEXT") == 0) {
      envSys.lcdPage = (envSys.lcdPage + 1) % 3;
    } else if (!pageVar.isNull()) {
      envSys.lcdPage = (uint8_t)clampInt(pageVar.as<int>(), 0, 2);
    } else {
      envSys.lcdPage = (envSys.lcdPage + 1) % 3;
    }

    out["ok"]      = true;
    out["page"]    = envSys.lcdPage;
    telemetryDirty = true;
    sendRpcResponse(device, rpcId, out);
    return;
  }

  out["error"] = "Unsupported method for device";
  sendRpcResponse(device, rpcId, out);
}

void handleMqttMessage(char* topic, byte* payload, unsigned int length) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) {
    Serial.printf("[MQTT] JSON parse error on %s: %s\n", topic, err.c_str());
    return;
  }

  if (strcmp(topic, TOPIC_GW_ATTR) == 0) {
    handleSharedAttributesUpdate(doc);
  } else if (strcmp(topic, TOPIC_GW_ATTR_RSP) == 0) {
    handleSharedAttributeResponse(doc);
  } else if (strcmp(topic, TOPIC_GW_RPC) == 0) {
    handleRpcCommand(doc);
  }
}

void publishTelemetry(unsigned long now) {
  if (!mqtt.connected()) {
    if ((now - lastOfflineCaptureMs) >= TELEM_INTERVAL_MS) {
      lastOfflineCaptureMs = now;
      enqueueOfflineFrame(now);
    }
    return;
  }

  if (offlineCount > 0) {
    flushOneOfflineFrame(now);
    return;
  }

  bool periodicDue = (now - lastTelemMs) >= TELEM_INTERVAL_MS;
  bool dirtyDue    = telemetryDirty && ((now - lastTelemMs) >= TELEM_MIN_GAP_MS);
  if (!periodicDue && !dirtyDue) return;

  lastTelemMs    = now;
  telemetryDirty = false;

  JsonDocument doc;
  JsonObject lObj = doc[DEV_LIGHT].to<JsonArray>().add<JsonObject>();
  populateLightTelemetry(lObj);

  JsonObject pObj = doc[DEV_PARKING].to<JsonArray>().add<JsonObject>();
  populateParkingTelemetry(pObj);

  JsonObject eObj = doc[DEV_ENV].to<JsonArray>().add<JsonObject>();
  populateEnvTelemetry(eObj);

  char payload[2048];
  size_t len = serializeJson(doc, payload, sizeof(payload));
  if (mqtt.publish(TOPIC_GW_TELEM, payload, len)) {
    Serial.printf("[TELEM] (%u bytes) L:%d%%(%.1fW) P:%s(%0.fcm,veh=%u) E:T%.1f/AQI%d/FLD%d%%/FLT:%s\n",
                  (unsigned)len,
                  lightSys.brightness,
                  lightSys.powerWatts,
                  parkSys.occupied ? "OCC" : "VAC",
                  parkSys.distanceCm,
                  (unsigned)parkSys.dailyVehicles,
                  envSys.temperature,
                  envSys.aqi,
                  envSys.waterLevelPct,
                  envSys.faultDetail);
  } else {
    Serial.println("[TELEM] Publish failed (check buffer size / broker).");
  }
}

void maintainNetwork(unsigned long now) {
  // Wi-Fi connection management (non-blocking)
  if (WiFi.status() != WL_CONNECTED) {
    wifiWasConnected = false;
    if ((now - lastWifiRetryMs) >= NET_RETRY_INTERVAL_MS) {
      lastWifiRetryMs = now;
      Serial.printf("[WIFI] Connecting to %s...\n", WIFI_SSID);
      WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    }
    return;
  }

  if (!wifiWasConnected) {
    wifiWasConnected = true;
    Serial.printf("[WIFI] Connected! IP=%s\n", WiFi.localIP().toString().c_str());
    if (!ntpConfigured) {
      configTime(7 * 3600, 0, "pool.ntp.org", "time.nist.gov");
      ntpConfigured = true;
      Serial.println("[NTP] Requested time sync (UTC+7).");
    }
  }

  // Run safely in local failsafe mode if placeholder token is unchanged
  if (!isTokenConfigured()) {
    if (!offlineNoticeShown) {
      offlineNoticeShown = true;
      Serial.println("[TB] TB_GATEWAY_TOKEN is not set! Running in LOCAL OFFLINE mode.");
      Serial.println("[TB] Paste your SmartCity-Gateway-01 Access Token in sketch.ino to connect.");
    }
    return;
  }

  // MQTT Gateway connection management (non-blocking)
  if (!mqtt.connected()) {
    if ((now - lastMqttRetryMs) >= NET_RETRY_INTERVAL_MS) {
      lastMqttRetryMs = now;
      char clientId[48];
      snprintf(clientId, sizeof(clientId), "SmartCity-ESP32-%04X", (uint16_t)(ESP.getEfuseMac() & 0xFFFF));

      esp_task_wdt_reset();
      Serial.printf("[MQTT] Connecting to %s:%u (%s) as %s...\n",
                    TB_MQTT_HOST, TB_MQTT_PORT, TB_MQTT_TLS ? "TLS" : "TCP", clientId);
      if (mqtt.connect(clientId, TB_GATEWAY_TOKEN, nullptr)) {
        if (mqttHasConnectedOnce) {
          mqttReconnects++;
        }
        mqttHasConnectedOnce = true;
        Serial.printf("[MQTT] Connected to ThingsBoard Cloud! (reconnects=%u)\n", (unsigned)mqttReconnects);

        mqtt.subscribe(TOPIC_GW_ATTR);
        mqtt.subscribe(TOPIC_GW_ATTR_RSP);
        mqtt.subscribe(TOPIC_GW_RPC);

        publishGatewayConnect(DEV_LIGHT,   TYPE_LIGHT);
        publishGatewayConnect(DEV_PARKING, TYPE_PARKING);
        publishGatewayConnect(DEV_ENV,     TYPE_ENV);
        publishInitialClientAttributes();

        // Pull persisted shared attributes on connect
        requestSharedAttribute(1, DEV_LIGHT,   "luxThreshold");
        requestSharedAttribute(2, DEV_LIGHT,   "idleBrightness");
        requestSharedAttribute(3, DEV_LIGHT,   "activeBrightness");
        requestSharedAttribute(4, DEV_LIGHT,   "motionHoldSec");
        requestSharedAttribute(5, DEV_PARKING, "occupiedDistanceCm");
        requestSharedAttribute(6, DEV_PARKING, "gateAutoCloseSec");
        requestSharedAttribute(7, DEV_ENV,     "tempAlarmThreshold");
        requestSharedAttribute(8, DEV_ENV,     "aqiAlarmThreshold");
        requestSharedAttribute(9, DEV_ENV,     "floodAlarmThreshold");

        telemetryDirty = true;
      } else {
        Serial.printf("[MQTT] Failed (rc=%d). Retrying in 5s (local FSM stays active).\n", mqtt.state());
      }
    }
  } else {
    mqtt.loop();
  }
}

// ============================================================================
// 11. SETUP & SUPER-LOOP
// ============================================================================
void setup() {
  Serial.begin(115200);
  Serial.println("\n=== Smart City IoT Hub (CTKT10 Group 3) Booting ===");

  // Pin modes
  pinMode(PIN_LDR, INPUT);
  pinMode(PIN_PIR, INPUT);
  pinMode(PIN_LAMP_LED, OUTPUT);

  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  pinMode(PIN_LED_VACANT, OUTPUT);
  pinMode(PIN_LED_OCCUPIED, OUTPUT);
  pinMode(PIN_BTN_GATE, INPUT_PULLUP);

  pinMode(PIN_MQ2, INPUT);
  pinMode(PIN_FLOOD, INPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_LED_WARN, OUTPUT);
  pinMode(PIN_BTN_ENV, INPUT_PULLUP);

  // Allocate ONLY Timer 0 for ESP32Servo (keeps Timers 1-3 free for analogWrite & tone)
  ESP32PWM::allocateTimer(0);
  gateServo.setPeriodHertz(50);
  gateServo.attach(PIN_SERVO, 500, 2400);
  gateServo.write(0);

  // Sensors & LCD
  dht.begin();
  Wire.begin(PIN_LCD_SDA, PIN_LCD_SCL);
  lcd.init();
  lcd.backlight();
  printLcdLine(0, "SmartCity Hub");
  printLcdLine(1, "Dang khoi dong..");

  // Load persisted thresholds from ESP32 NVS flash
  loadConfigFromNvs();

  // Networking
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

#if USE_MQTT_TLS
  wifiClient.setCACert(TB_ROOT_CA);
  wifiClient.setHandshakeTimeout(8);
#endif
  mqtt.setServer(TB_MQTT_HOST, TB_MQTT_PORT);
  mqtt.setBufferSize(3072);
  mqtt.setKeepAlive(60);
  mqtt.setCallback(handleMqttMessage);

  // Hardware Task Watchdog (ESP-IDF v4 & v5 compatible)
#if defined(ESP_IDF_VERSION_MAJOR) && ESP_IDF_VERSION_MAJOR >= 5
  esp_task_wdt_config_t wdtCfg = {
    .timeout_ms = WDT_TIMEOUT_SEC * 1000,
    .idle_core_mask = 0,
    .trigger_panic = true
  };
  esp_task_wdt_reconfigure(&wdtCfg);
  esp_task_wdt_add(NULL);
#else
  esp_task_wdt_init(WDT_TIMEOUT_SEC, true);
  esp_task_wdt_add(NULL);
#endif

  Serial.println("[BOOT] Local FSMs + NVS + WDT active. Attempting Wi-Fi + ThingsBoard MQTT...");
}

void loop() {
  esp_task_wdt_reset();
  unsigned long now = millis();

  pollSensors(now);
  updateStreetlight(now);
  updateParking(now);
  updateEnvironment(now);
  updateLcd(now);
  maintainNetwork(now);
  publishTelemetry(now);

  if ((now - lastMetricsSaveMs) >= NVS_METRICS_SAVE_MS) {
    lastMetricsSaveMs = now;
    saveMetricsToNvs(false);
  }

  if (rebootScheduled && (long)(now - rebootAtMs) >= 0) {
    Serial.println("[SYS] Executing scheduled ESP.restart()...");
    Serial.flush();
    ESP.restart();
  }
}

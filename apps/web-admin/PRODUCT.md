# Product — Web Admin (`@smartcity/web-admin`)

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary user:** Quản trị viên hệ thống đô thị thông minh (City Administrator) overseeing governance, configuration, telemetry history, and alarm resolution from a desktop or tablet browser.
- **Secondary user:** `CTKT10` capstone evaluators testing map inspection, threshold sync, and alarm workflows.

## Product Purpose

Multi-page system administration portal connected directly to ThingsBoard Cloud via `@smartcity/tb-client` (with Vite dev proxy locally and Netlify `/api/*` rewrite in production).

## Positioning

Goes beyond the default ThingsBoard UI with a tailored Vietnamese Smart City operations portal combining live geospatial campus monitoring, inline `SHARED_SCOPE` threshold synchronization, and direct two-way RPC controls in one interface.

## Operating Context

- Runs in desktop/tablet browsers locally (`npm run dev:web`) or deployed on Netlify via `netlify.toml`.
- Includes an interactive Demo Mode (`Dùng thử Chế độ Demo`) for testing all 6 routes without a ThingsBoard account.

## Capabilities and Constraints

- **6 core routes:**
  - `/` (`OverviewPage`): KPI strip, interactive HVKTMM Leaflet map with selectable pins, live dual-line trend chart (`15p`/`1g`/`24g`), and right-side device inspector (metrics, quick RPC, inline `luxThreshold`/`tempAlarmThreshold` sync, active alarms Ack/Clear).
  - `/devices` (`DevicesPage`): Devices CRUD, Access Token modal with copy button, and `SERVER_SCOPE` GPS/zone editor.
  - `/analytics` (`AnalyticsPage`): Recharts historical time-series (`15p`/`1g`/`6g`/`24g`) for all 3 devices.
  - `/config` (`ConfigPage`): Full `SHARED_SCOPE` threshold policy editor synced to ESP32 via `v1/gateway/attributes`.
  - `/alarms` (`AlarmsPage`): Filterable alarm table (`ACTIVE`/`UNACK`/`ANY`/`CLEARED`) with Ack & Clear actions.
  - `/users` (`UsersPage`): Current profile plus ThingsBoard Customers & Users directory (gracefully handles HTTP 403 for non-admin roles).
- **Language:** Vietnamese UI copy with bilingual IoT technical terms (`AUTO`/`MANUAL`, `FSM`, `AQI`, `lux`, `RPC`, `ms`).
- **Constraints:** No custom backend; all browser calls route through `/api/*` proxy unless overridden in Advanced API Base URL settings.

## Brand Commitments

- **App title:** `SmartCity HVKTMM` — Cổng Quản trị Đô thị Thông minh.
- Inherits durable brand commitments and evidence from root `PRODUCT.md`.

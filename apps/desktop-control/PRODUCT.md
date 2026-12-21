# Product — Desktop Control Center (`@smartcity/desktop-control`)

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary user:** Điều hành viên Trung tâm Giám sát (Command Center Operator) monitoring all 3 Smart City subsystems on a single screen and responding rapidly to emergencies.
- **Secondary user:** `CTKT10` capstone evaluators running the standalone Windows portable `.exe`.

## Product Purpose

Standalone Electron desktop console (`SmartCity-Control-1.0.0-portable.exe`) providing simultaneous multi-device live control, master emergency override actions, active alarm handling, and an exportable RPC audit log.

## Positioning

Eliminates page switching during critical incidents by placing emergency master actions, all 3 subsystem control cards with round-trip RPC latency (`ms`), and a live CSV-exportable activity log side by side in a single standalone executable.

## Operating Context

- Packaged as a portable Windows `.exe` via `electron-builder` (`npm run package:desktop`) with no dev server required.
- Executes ThingsBoard REST/RPC requests inside Electron's main process over IPC to bypass `file://` CORS restrictions.
- Includes Demo Mode (`Dùng thử Chế độ Demo`) for credential-free inspection and testing.

## Capabilities and Constraints

- **Emergency master bar:** `Bật toàn bộ đèn` (100%), `Mở khẩn cấp rào chắn`, `Tắt tất cả còi`, and `Về tự động` (`restoreAutoMode`).
- **3-subsystem live control matrix:**
  - Streetlight: mode switch (`AUTO`/`MANUAL`), continuous brightness slider (`0–100%`), apply action, and last RPC latency (`ms`).
  - Parking: live occupancy & distance, `Mở rào`, `Đóng rào`, `Về tự động`, and last RPC latency (`ms`).
  - Environment: temp/humidity/AQI/water level, mute/unmute toggle, buzzer test, LCD page switcher (`NEXT`), and last RPC latency (`ms`).
- **Live activity log & alarms panel:** Timestamped RPC requests/responses with latency (`ms`), UTF-8 BOM CSV export via native Save dialog, clear log button, and inline active Alarms tab (`Ack`/`Clear`).
- **Language:** Vietnamese UI copy with bilingual IoT technical terms (`AUTO`/`MANUAL`, `RPC`, `CSV`, `ms`).

## Brand Commitments

- **App title:** `Trung tâm Điều khiển` — Desktop Command Center · SmartCity HVKTMM.
- Inherits durable brand commitments and evidence from root `PRODUCT.md`.

# Product — Mobile Field Controller (`@smartcity/mobile-control`)

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

- **Primary user:** Kỹ thuật viên hiện trường (Field Technician) checking live node health, operating actuators directly on site, and acknowledging alarms one-handed on a smartphone.
- **Secondary user:** `CTKT10` capstone evaluators running the app through Expo Go (`--tunnel`) or an EAS-built Android `.apk`.

## Product Purpose

Cross-platform React Native (Expo SDK 58) field control app connecting directly to ThingsBoard Cloud via `@smartcity/tb-client` for rapid monitoring, quick RPC control, and alarm acknowledgment.

## Positioning

Purpose-built for mobile campus demonstrations and field checks — works over 4G/5G via Expo Go tunnel (bypassing restrictive classroom Wi-Fi LANs) and persists ThingsBoard host and JWT session securely via `AsyncStorage`.

## Operating Context

- Delivered via Expo Go QR scan (`npm run dev:mobile:tunnel` or `npm run dev:mobile`) and optional EAS Android `.apk` (`eas.json` `preview` profile).
- Connects natively over HTTPS/WSS to ThingsBoard Cloud with automatic 2s REST polling fallback.
- Includes Demo Mode (`Dùng thử Chế độ Demo`) for testing all controls without logging in.

## Capabilities and Constraints

- **3 top-segmented views (`Tất cả` / `Điều khiển` / `Cảnh báo`):**
  - Summary alert banner with quick `Xác nhận` action on the `Tất cả` view.
  - **Streetlight (`Đèn đường Khu A`):** live `lux` & mode, touch `BrightnessSlider` (`0–100%`, 5% snap, presets `0/30/60/100%`, commits on release), `Bật đèn 100%` and `Chế độ Tự động`.
  - **Parking (`Bãi đỗ xe Cổng 1`):** live distance & gate angle, `Mở rào`, `Đóng rào`, `Tự động`, and `Mở khẩn cấp rào chắn`.
  - **Environment (`Trạm môi trường`):** live temperature, AQI, water level, humidity & LCD page, dynamic `Tắt còi`/`Bật còi`, `Thử còi`, and `Đổi màn hình`.
  - Global `Khôi phục toàn bộ chế độ Tự động` action and live gateway status footer.
  - **Alerts (`Cảnh báo`):** filterable (`Đang mở` / `Chưa XN` / `Tất cả`) with inline `Xác nhận` (Ack) and `Xóa` (Clear).
- **Language:** Vietnamese UI copy with bilingual IoT technical terms (`AUTO`/`MANUAL`, `AQI`, `lux`, `REST 2s`, `ms`).
- **Constraints:** Preserve Expo SDK 58 workspace compatibility (`main: "index.ts"`, single deduped React instance, Metro monorepo `watchFolders`, `whatwg-url-minimum` `URLSearchParams`).

## Brand Commitments

- **App title:** `SmartCity HVKTMM` — Kỹ thuật viên hiện trường.
- Inherits durable brand commitments and evidence from root `PRODUCT.md`.

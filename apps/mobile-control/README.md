# SmartCity Mobile Control (`@smartcity/mobile-control`)

Ứng dụng di động dành cho **Kỹ thuật viên hiện trường (Field Operator)**, xây dựng bằng **React Native + Expo + TypeScript**, dùng chung SDK `@smartcity/tb-client` với Website quản trị và Desktop Console.

## Tính năng chính
- **Đăng nhập (`LoginScreen`):** Kết nối trực tiếp tới ThingsBoard Cloud (`https://thingsboard.cloud` mặc định), lưu host/email/JWT bằng `AsyncStorage`.
- **Giám sát nhanh (`MonitorScreen`):** 3 thẻ trạng thái trực tuyến (`Online`/`Offline`), WebSocket trực tiếp (tự fallback REST 2s), cập nhật chỉ số **Đèn đường**, **Bãi đỗ xe**, **Trạm môi trường**.
- **Điều khiển nhanh (`ControlScreen`):**
  - Đèn đường: chuyển `AUTO / MANUAL`, Bật/Tắt, thanh trượt độ sáng `0–100%` (preset `0 / 30 / 60 / 100%`).
  - Bãi đỗ xe: Mở rào chắn, Đóng rào chắn, Mở khẩn cấp, Trả về Tự động.
  - Môi trường: Tắt còi (`MUTE`), Bật lại còi (`UNMUTE`), Thử còi (`TEST`), đổi trang LCD1602 (`0 / 1 / 2 / NEXT`).
  - Nút khôi phục toàn bộ chế độ Tự động.
- **Cảnh báo (`AlertsScreen`):** Lọc cảnh báo (`Đang hoạt động`, `Chưa xác nhận`, `Tất cả`), **Xác nhận (Ack)** và **Xóa (Clear)** nhanh.

## Thiết bị ThingsBoard yêu cầu
- `Smart-Streetlight-01` (`SmartStreetlight`)
- `Smart-Parking-01` (`SmartParking`)
- `Smart-Environment-01` (`SmartEnvironment`)

## Chạy thử bằng Expo Go (Khuyến nghị)
Từ thư mục gốc monorepo:

```powershell
# Đảm bảo SDK đã build
npm run build:sdk

# Chế độ Tunnel (khuyên dùng trên Wi-Fi trường học / 4G / 5G)
npm run dev:mobile:tunnel

# Hoặc cùng mạng LAN
npm run dev:mobile
```

Mở ứng dụng **Expo Go** trên điện thoại và quét mã QR hiển thị trong terminal.

## Kiểm tra kiểu & xuất bundle Android
```powershell
npm run typecheck:mobile
npm run export:mobile
```

## Build file cài đặt Android `.apk` (Tùy chọn – EAS Cloud Build)
```powershell
cd apps/mobile-control
npx eas login
npx eas build -p android --profile preview
```
Cấu hình build đã được thiết lập sẵn trong `eas.json` (`profile: preview` → `buildType: "apk"`).

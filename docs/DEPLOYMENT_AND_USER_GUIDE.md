# Hướng dẫn Triển khai & Sử dụng Hệ thống Smart City (ThingsBoard)

Tài liệu kỹ thuật hướng dẫn cài đặt, triển khai và vận hành toàn bộ 5 thành phần của hệ thống Smart City (`Wokwi`, `Firmware ESP32`, `ThingsBoard Cloud`, `Web Admin`, `Desktop Console`, `Mobile App`).

---

## 1. Cấu hình ThingsBoard Cloud

Bạn có thể chọn **Cách A (Tự động bằng script)** hoặc **Cách B (Import JSON thủ công)**.

### Cách A: Tự động (Khuyên dùng)
1. Sao chép `.env.example` thành `.env` tại thư mục gốc repo và điền tài khoản **Tenant Admin** ThingsBoard Cloud:
   ```env
   TB_BASE_URL=https://thingsboard.cloud
   TB_USERNAME=your-email@example.com
   TB_PASSWORD=your-password
   ```
2. Build SDK và chạy script khởi tạo (idempotent — chạy lại nhiều lần không tạo trùng):
   ```powershell
   npm run build:sdk
   npm run provision -- --dry-run      # Kiểm tra file JSON cục bộ
   npm run provision -- --show-token   # Tạo Profiles, Gateway, 3 Devices & in Gateway Token
   ```
3. Script sẽ tự tạo:
   - 3 Device Profiles kèm Alarm Rules: `SmartStreetlight`, `SmartParking`, `SmartEnvironment`.
   - Thiết bị Gateway: `SmartCity-Gateway-01` (`isGateway: true`).
   - 3 thiết bị logic: `Smart-Streetlight-01`, `Smart-Parking-01`, `Smart-Environment-01` kèm thuộc tính mặc định `SERVER_SCOPE` và `SHARED_SCOPE`.
   - 2 quan hệ liên thiết bị (`EvacuateGate`, `EvacuateLight`) và Rule Chain **`SmartCity Emergency Orchestration`** (tự động mở rào chắn `EMERGENCY_OPEN` & bật đèn 100% khi `Smart-Environment-01` vượt ngưỡng nguy hiểm).

### Cách B: Import JSON thủ công qua giao diện ThingsBoard
Sử dụng các file sẵn có trong `docs/thingsboard-exports/`:
- **Profiles → Device profiles → `+` → Import device profile**:
  - `profiles/smart-streetlight-profile.json`
  - `profiles/smart-parking-profile.json`
  - `profiles/smart-environment-profile.json`
- **Rule chains → `+` → Import rule chain**:
  - `rule-chains/smartcity-emergency-orchestration.json` (kèm nối telemetry `Smart-Environment-01` từ Root Rule Chain để kích hoạt tự động hóa đám mây).
- **Dashboards → `+` → Import dashboard**:
  - `dashboards/smartcity-overview-dashboard.json`
- Sau đó tạo Gateway và 3 thiết bị logic theo hướng dẫn trong [PHASE1_THINGSBOARD_SETUP.md](PHASE1_THINGSBOARD_SETUP.md).

---

## 2. Chạy mô phỏng phần cứng Wokwi & Firmware ESP32

1. Mở project `firmware/smartcity_hub/` trên [Wokwi](https://wokwi.com/) (hoặc VS Code Wokwi extension), đảm bảo có đủ `diagram.json`, `sketch.ino`, `libraries.txt`, `wokwi.toml`.
2. Dán **Gateway Access Token** của `SmartCity-Gateway-01` vào dòng `TB_GATEWAY_TOKEN` trong `firmware/smartcity_hub/sketch.ino`.
   - Nếu giữ nguyên placeholder `YOUR_THINGSBOARD_GATEWAY_TOKEN`, firmware vẫn hoạt động ở chế độ **offline local failsafe** (tự động điều khiển cảm biến, đèn, rào chắn, còi và LCD1602 hiển thị `NET:LOCAL`).
   - Firmware `v1.1.0` tích hợp **ESP32 NVS (`Preferences.h`)** lưu bền vững 9 ngưỡng cấu hình xuống flash, **Hardware Watchdog Timer (`esp_task_wdt`, 10s)** tự phục hồi khi treo, và phát telemetry sức khỏe Gateway (`wifiRssi`, `uptimeSec`, `freeHeapKb`, `mqttReconnects`).
3. Nhấn **Start Simulation** và kiểm tra Serial Monitor:
   - Wi-Fi kết nối `Wokwi-GUEST` thành công.
   - MQTT kết nối `mqtt.thingsboard.cloud:1883` và gửi `v1/gateway/connect` cho cả 3 thiết bị.
   - LCD dòng 2 hiển thị `NET:OK`.
4. Kiểm chứng kết nối từ máy tính bằng lệnh smoke test:
   ```powershell
   npm run smoke             # Đọc telemetry & alarm mới nhất
   npm run smoke -- --rpc    # Test RPC đèn đường (MANUAL 80% -> AUTO)
   npm run smoke -- --all-rpc # Test RPC cả 3 thiết bị và in bảng độ trễ (ms)
   ```

---

## 3. Triển khai Website Quản trị (`apps/web-admin`)

### Chạy cục bộ (Dev)
```powershell
npm run dev:web
```
Truy cập `http://localhost:5173`. Vite dev server tự động proxy `/api` và `/api/ws` tới `https://thingsboard.cloud` để tránh lỗi CORS.

### Triển khai lên Netlify (Production)
Repo đã cấu hình sẵn [netlify.toml](../netlify.toml):
- **Build command:** `npm run build:sdk && npm run build:web`
- **Publish directory:** `apps/web-admin/dist`
- **Proxy rewrite:** `/api/*` → `https://thingsboard.cloud/api/:splat` (`status = 200`, `force = true`), đặt **trước** SPA fallback `/*` → `/index.html`.

Các bước:
1. Kết nối repo GitHub `thingsboard-city` trên Netlify.
2. Không cần chỉnh sửa Build settings (Netlify tự đọc `netlify.toml`).
3. Sau khi deploy, mở URL Netlify → đăng nhập bằng tài khoản ThingsBoard Cloud. (Nếu môi trường mạng chặn WebSocket qua proxy, SDK tự động chuyển về REST polling 2s.)

---

## 4. Phần mềm Desktop Điều khiển (`apps/desktop-control`)

### Đóng gói Windows `.exe` độc lập (Khuyên dùng)
```powershell
npm run package:desktop
```
File thực thi tạo ra tại:
`apps/desktop-control/release/SmartCity-Control-1.0.0-portable.exe`

Mở trực tiếp file `.exe` (không cần chạy dev server):
- Đăng nhập tài khoản ThingsBoard Cloud (Electron main process gửi HTTP qua IPC để bỏ qua giới hạn CORS của `file://`).
- **Thanh khẩn cấp (Emergency Bar):** Bật toàn bộ đèn 100%, Mở khẩn cấp rào chắn, Tắt tất cả còi báo động, Khôi phục chế độ Tự động.
- **Lưới điều khiển 3 phân hệ đồng thời** kèm phản hồi độ trễ (`ms`).
- **Dock nhật ký RPC & Cảnh báo:** Ghi mọi lệnh RPC gửi/nhận và hỗ trợ xuất **CSV** (UTF-8 BOM, mở trực tiếp bằng Excel).

### Chạy chế độ Dev
```powershell
npm run dev:desktop
```
> Lưu ý: nếu npm bỏ qua postinstall scripts của Electron, script `dev.mjs` sẽ báo lỗi rõ ràng. Chạy `node node_modules/electron/install.js` để tải binary Electron hoặc dùng thẳng file `.exe` từ `npm run package:desktop`.

---

## 5. Ứng dụng Di động (`apps/mobile-control`)

### Chạy bằng Expo Go (Khuyên dùng)
```powershell
npm run dev:mobile:tunnel   # Khuyên dùng khi dùng Wi-Fi trường học / 4G / 5G
# hoặc nếu điện thoại và máy tính cùng mạng LAN:
npm run dev:mobile
```
Mở app **Expo Go** trên điện thoại và quét mã QR trong terminal.

### Các màn hình chính
- **Đăng nhập:** Host (mặc định `https://thingsboard.cloud`), Email, Mật khẩu (lưu cục bộ qua `AsyncStorage`).
- **Giám sát:** 3 thẻ live (Đèn đường, Bãi đỗ xe `TRỐNG`/`CÓ XE`, Môi trường 2×2), trạng thái kết nối `WS trực tiếp` / `REST 2s`.
- **Điều khiển:** Chuyển `AUTO`/`MANUAL`, Bật/Tắt & thanh trượt độ sáng `0–100%`, Mở/Đóng/Khẩn cấp rào chắn, Tắt/Bật/Thử còi, đổi trang LCD1602 (`0 / 1 / 2 / Tiếp`), Khôi phục toàn bộ Tự động.
- **Cảnh báo:** Lọc (`Đang hoạt động`, `Chưa xác nhận`, `Tất cả`), **Xác nhận (Ack)** và **Xóa (Clear)** nhanh.

### Build file cài đặt Android `.apk` (Tùy chọn)
```powershell
cd apps/mobile-control
npx eas login
npx eas build -p android --profile preview
```

---

## 6. Kiểm tra tổng thể toàn bộ Monorepo

Chạy một lệnh duy nhất để xác nhận cả 5 sản phẩm và file JSON export:
```powershell
npm run verify:all
```

### Kịch bản mô phỏng sự cố trong Chế độ Demo
Khi đăng nhập bằng **Dùng thử Chế độ Demo** trên Web Admin, Desktop Console hoặc Mobile App, thanh **Mô phỏng sự cố (Demo · Rule Chain)** cung cấp 5 nút kích hoạt tức thì:
- **Cháy / Khí gas** (`AQI 820`, `44.5°C`) & **Ngập nước** (`86%`): tạo cảnh báo `CRITICAL` và chạy mô phỏng Rule Chain tự động gửi `EMERGENCY_OPEN` tới bãi đỗ xe + `100%` tới đèn đường.
- **Đêm + Có người** (`85 lux`, `motion: true` → `NIGHT_ACTIVE`).
- **Xe vào cổng** (`14.5 cm` → `GATE_OPEN`).
- **Về bình thường**: khôi phục chế độ `AUTO` và đóng toàn bộ cảnh báo demo.

---

## 7. Xử lý sự cố thường gặp

| Hiện tượng | Nguyên nhân | Cách khắc phục |
| --- | --- | --- |
| Web Admin báo lỗi CORS khi gọi ThingsBoard | Truy cập thẳng URL `thingsboard.cloud` từ trình duyệt | Chạy qua Vite dev proxy (`npm run dev:web`) hoặc deploy Netlify với `netlify.toml` (`/api/*` status `200`, `force = true`). |
| Wokwi hiển thị `NET:LOCAL` | Chưa điền `TB_GATEWAY_TOKEN` hoặc mất Wi-Fi/MQTT | Kiểm tra lại token của `SmartCity-Gateway-01`; firmware tự reconnect mỗi 5 giây. |
| `npm run dev:desktop` báo thiếu `electron.exe` | npm 11 bỏ qua `postinstall` script của Electron | Chạy `node node_modules/electron/install.js` hoặc build portable `.exe` bằng `npm run package:desktop`. |
| Expo Go không tải được bundle trên Wi-Fi trường | Mạng nội bộ chặn giao tiếp LAN giữa PC và điện thoại | Dùng `npm run dev:mobile:tunnel` (hoạt động qua 4G/5G). |
| Script `npm run provision` / `smoke` báo thiếu credentials | Chưa có file `.env` ở thư mục gốc | Sao chép `.env.example` thành `.env` và điền `TB_USERNAME`, `TB_PASSWORD`. |
| Tài khoản ThingsBoard Cloud hết hạn trial 30 ngày | Hết thời gian dùng thử | Tạo trial mới → cấu hình `.env` → chạy `npm run provision -- --show-token` để dựng lại toàn bộ trong < 1 phút. |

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
3. Script `[6/6]` sẽ tự tạo / đồng bộ:
   - 3 Device Profiles kèm Alarm Rules (`SmartStreetlight`, `SmartParking`, `SmartEnvironment` — tự động bổ sung rule mới như `SENSOR_FAULT`).
   - Thiết bị Gateway: `SmartCity-Gateway-01` (`isGateway: true`).
   - 3 thiết bị logic: `Smart-Streetlight-01`, `Smart-Parking-01`, `Smart-Environment-01` kèm thuộc tính mặc định `SERVER_SCOPE` và `SHARED_SCOPE`.
   - 2 quan hệ liên thiết bị (`EvacuateGate`, `EvacuateLight`) và Rule Chain **`SmartCity Emergency Orchestration`** (tự động mở rào chắn `EMERGENCY_OPEN` & bật đèn 100% khi `Smart-Environment-01` vượt ngưỡng nguy hiểm).
   - Hệ thống **Assets đô thị**: `SmartCity-District-01` (*Khu đô thị HVKTMM*) → 3 phân khu (`Zone-A-Lighting`, `Zone-B-Parking`, `Zone-C-Environment`) → 3 thiết bị logic qua 6 quan hệ `Contains`.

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
   - Firmware `v1.2.0` tích hợp:
     - **ESP32 NVS (`Preferences.h`)**: lưu bền vững 9 ngưỡng cấu hình + chỉ số `energySavedWh`, `dailyVehicles`, `avgDwellSec` xuống flash (tự ghi mỗi 60s khi thay đổi và trước khi reboot).
     - **Hardware Watchdog Timer (`esp_task_wdt`, 10s)** tự phục hồi khi treo.
     - **Bộ đệm ngoại tuyến Store-and-Forward (24 bản ghi)** kèm đồng bộ thời gian **NTP (`time.h`)** gửi payload `{ ts, values }` khi kết nối MQTT lại.
     - **Phát hiện lỗi cảm biến phần cứng (`SENSOR_FAULT`)** cho DHT22 (`NaN` × 3) và HC-SR04 (timeout × 5), hiển thị `ERR:<faultDetail>` trên LCD trang 2.
     - **Chỉ số Smart City tại biên**: công suất `powerWatts` / điện năng tiết kiệm `energySavedWh` (đèn 60W ban đêm), `dailyVehicles` & `avgDwellSec` (chống rung 1s).
     - **RPC bảo trì & OTA metadata**: `getDiagnostics`, `rebootDevice` (bắt buộc `{ confirm: true }`), client attributes `fw_title` / `fw_version` / `fw_state`.
     - **Tùy chọn MQTTS / TLS (`USE_MQTT_TLS`)**: đặt `#define USE_MQTT_TLS 1` ở đầu `sketch.ino` để chuyển sang `WiFiClientSecure` cổng `8883` xác thực chứng chỉ gốc **Sectigo Public Server Authentication Root E46** (`TB_ROOT_CA`); mặc định `0` để mô phỏng Wokwi chạy nhanh.
   - *Lưu ý đồng bộ Wokwi:* Khi nâng cấp lên `v1.2.0`, sao chép nội dung mới của `firmware/smartcity_hub/sketch.ino` vào project Wokwi (giữ nguyên `TB_GATEWAY_TOKEN` của bạn) và nối telemetry `Smart-Environment-01` trong Root Rule Chain sang `SmartCity Emergency Orchestration`.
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
URL triển khai hiện tại (chế độ **riêng tư — yêu cầu đăng nhập nhóm Netlify**):
- `https://smartcity-hvktmm.netlify.app`

Repo đã cấu hình sẵn [netlify.toml](../netlify.toml):
- **Build command:** `npm run build:sdk && npm run build:web`
- **Publish directory:** `apps/web-admin/dist`
- **Proxy rewrite:** `/api/*` → `https://thingsboard.cloud/api/:splat` (`status = 200`, `force = true`), đặt **trước** SPA fallback `/*` → `/index.html`.

Tính năng nổi bật trên Web Admin (`v1.2`):
- **Chế độ vận hành đô thị** (`Vận hành chuẩn`, `Tiết kiệm đêm`, `Giờ cao điểm / Sự kiện`, `Sơ tán khẩn cấp` kèm modal xác nhận).
- **Chỉ số an toàn đô thị (0–100)**, **hiệu suất tiết kiệm năng lượng**, và sức khỏe từng phân khu (`Khu A / B / C`).
- **Biểu đồ lịch sử có đường ngưỡng (`ReferenceLine`)** trực tiếp từ `SHARED_SCOPE` + **Xuất CSV** (UTF-8 BOM) ở cả trang Biểu đồ và Cảnh báo.
- **Chẩn đoán & Khởi động lại hub ESP32** trực tiếp trong trang Thiết bị IoT.

Các bước kết nối Git CD (nếu muốn tự động redeploy mỗi lần push `main`):
1. Kết nối repo GitHub `thingsboard-city` trên Netlify.
2. Không cần chỉnh sửa Build settings (Netlify tự đọc `netlify.toml`).
3. Sau khi deploy, mở URL Netlify → đăng nhập bằng tài khoản ThingsBoard Cloud (hoặc **Dùng thử Chế độ Demo**).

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
- **Tính năng Desktop Native:** Biểu tượng `.ico` Berry/Obsidian riêng (tự tạo bằng `scripts/generate-icon.mjs`), **System Tray** hiển thị số cảnh báo trực tiếp, thông báo toast Windows + chuông báo động Web Audio khi có cảnh báo `CRITICAL` (có nút tắt/bật), phím tắt (`Ctrl+1/2/3`, `Ctrl+E`, `Ctrl+M`, `F5`, `?`), **Chế độ đô thị**, và modal **Chẩn đoán / Khởi động lại hub**.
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
- **Đăng nhập:** Host (mặc định `https://thingsboard.cloud`), Email, Mật khẩu. Token JWT (`access` & `refresh`) được mã hóa trong Android Keystore / iOS Keychain thông qua `expo-secure-store` (tự động di chuyển và xóa bản cũ trên `AsyncStorage` nếu có; host/email vẫn lưu cục bộ qua `AsyncStorage`).
- **Giám sát:** 3 thẻ live (Đèn đường, Bãi đỗ xe `TRỐNG`/`CÓ XE`, Môi trường 2×2), trạng thái kết nối `WS trực tiếp` / `REST 2s`.
- **Điều khiển:** Chuyển `AUTO`/`MANUAL`, Bật/Tắt & thanh trượt độ sáng `0–100%`, Mở/Đóng/Khẩn cấp rào chắn, Tắt/Bật/Thử còi, đổi trang LCD1602 (`0 / 1 / 2 / Tiếp`), Khôi phục toàn bộ Tự động.
- **Cảnh báo:** Lọc (`Đang hoạt động`, `Chưa xác nhận`, `Tất cả`), **Xác nhận (Ack)** và **Xóa (Clear)** nhanh.
- **Tuần tra hiện trường:** Rung cảnh báo theo mẫu khi phát sinh cảnh báo `CRITICAL` mới (có nút bật/tắt trên header), thanh **Chế độ vận hành đô thị**, và nút **Ghi nhận kiểm tra hiện trường** (3 mẫu nhanh + ghi chú tùy chỉnh, lưu `SERVER_SCOPE` trên ThingsBoard).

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
Khi đăng nhập bằng **Dùng thử Chế độ Demo** trên Web Admin, Desktop Console hoặc Mobile App, thanh **Mô phỏng tình huống** cung cấp 6 nút kích hoạt tức thì:
- **Cháy / Khí gas** (`AQI 820`, `44.5°C`) & **Ngập nước** (`86%`): tạo cảnh báo `CRITICAL` và chạy mô phỏng Rule Chain tự động gửi `EMERGENCY_OPEN` tới bãi đỗ xe + `100%` tới đèn đường.
- **Lỗi cảm biến** (`SENSOR_FAULT`): giả lập mất tín hiệu DHT22 để kiểm tra chẩn đoán phần cứng & cảnh báo `WARNING`.
- **Đêm + Có người** (`85 lux`, `motion: true` → `NIGHT_ACTIVE`).
- **Xe vào cổng** (`14.5 cm` → `GATE_OPEN`, tăng `dailyVehicles`).
- **Về bình thường**: khôi phục chế độ `AUTO`, xóa cờ lỗi cảm biến và đóng toàn bộ cảnh báo demo.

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

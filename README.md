# UEL SmartAttend — Điểm danh sinh viên bằng mã QR động

Phần mềm điểm danh cho giảng viên: nhập danh sách lớp từ Excel/CSV, chiếu **mã QR tự đổi** lên màn
hình, sinh viên quét bằng điện thoại và điền MSSV + họ tên (có **gợi ý tên** để nhập nhanh).
Kết quả hiện ngay trên máy giảng viên và xuất ra Excel.

- **Một file `.exe`, không cần cài đặt.** Chạy trên Windows 10/11; dùng PowerShell và .NET Framework có sẵn.
- **Chế độ 4G (bật/tắt được):** mở một đường hầm Cloudflare miễn phí để sinh viên dùng 4G hoặc
  Wi-Fi bất kỳ, không cần chung mạng với giảng viên. `cloudflared` đã nằm sẵn trong file `.exe`.
  Phần mềm tự kiểm tra địa chỉ trước khi đưa vào mã QR; nếu Cloudflare lỗi thì tự chuyển sang
  [Pinggy](https://pinggy.io) qua `ssh` có sẵn trong Windows (tự gia hạn mỗi ~54 phút), rồi tự quay về Cloudflare khi Cloudflare ổn lại.
- **Chống điểm danh hộ:** mã QR đổi theo chu kỳ (2–600 giây). Sau khi quét đúng mã, sinh viên có
  đủ thời gian điền (5–900 giây), không bị văng khi mã đổi. Mã được kiểm tra theo giờ máy giảng
  viên nên điện thoại lệch giờ vẫn hoạt động.
- **Quản lý lớp:** nhập Excel `.xlsx`/CSV theo mẫu của trường, nhiều lớp học phần, xóa lớp (có
  hoàn tác), điểm cộng, ghi chú, thống kê toàn khóa, xuất Excel.

## Tải và chạy

1. Vào mục **[Releases](../../releases)**, tải `UEL-SmartAttend.exe`.
2. Nhấp đúp để chạy. Windows có thể báo *"Windows protected your PC"* vì file chưa được ký số:
   bấm **More info → Run anyway**. Khi Windows hỏi quyền mạng cho PowerShell, bấm **Allow**.
3. Trình duyệt tự mở trang giảng viên tại `http://localhost:8080`. Giữ cửa sổ đen mở trong suốt buổi học.

Hướng dẫn đầy đủ: **[HUONG-DAN-SU-DUNG.md](HUONG-DAN-SU-DUNG.md)**.

## Dữ liệu và quyền riêng tư

- Dữ liệu điểm danh nằm trong trình duyệt trên máy giảng viên. Bản sao danh sách lớp (để điện
  thoại sinh viên đối chiếu) và cài đặt nằm ở `%LOCALAPPDATA%\UEL-SmartAttend\data`.
  Phần mềm không gửi dữ liệu đi đâu khác.
- Khi bật chế độ 4G, ai có link (địa chỉ đổi mỗi lần chạy) đều mở được form điểm danh và thấy tên
  + MSSV của lớp để gợi ý. Người ngoài không sửa được danh sách lớp, không xem được dữ liệu điểm
  danh và không bật/tắt được chế độ 4G.
- Danh sách lớp mẫu (`sample-class.csv`) là **dữ liệu hư cấu**.

## Chạy từ mã nguồn

```powershell
# Chạy trực tiếp (chế độ 4G cần: winget install --id Cloudflare.cloudflared)
.\Chay-App-Diem-Danh.bat

# Chạy bộ kiểm thử (Node.js 18+)
node --test tests/*.test.js

# Đóng gói dist\UEL-SmartAttend.exe (dùng csc.exe có sẵn trong Windows)
powershell -NoProfile -ExecutionPolicy Bypass -File packaging\build.ps1
```

`build.ps1` lấy `cloudflared.exe` từ bản đã cài bằng winget, từ `tools\cloudflared.exe`, hoặc tải
bản mới nhất từ GitHub của Cloudflare. Script kiểm tra chữ ký số của Cloudflare trước khi đóng gói.

| Thành phần | Vai trò |
|---|---|
| `server.ps1` | Máy chủ HTTP (PowerShell): phục vụ giao diện, đồng bộ danh sách lớp, nhận điểm danh, điều khiển đường hầm |
| `index.html`, `styles.css`, `app.js` | Giao diện giảng viên và cổng sinh viên |
| `qr-token.js`, `qr-generator.js` | Mã QR theo chu kỳ và vẽ QR (không dùng thư viện ngoài) |
| `import-parser.js`, `xlsx-writer.js`, `excel-export.js` | Đọc Excel/CSV, xuất `.xlsx` |
| `attendance-core.js`, `stats-engine.js` | Ghi nhận điểm danh, thống kê |
| `packaging/` | Trình khởi chạy `.exe` (C#), icon, script build |
| `tests/` | Bộ kiểm thử (`node:test`) |

## Giấy phép bên thứ ba

File `.exe` có kèm [cloudflared](https://github.com/cloudflare/cloudflared) (Apache License 2.0),
xem [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).

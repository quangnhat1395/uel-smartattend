# Hướng dẫn sử dụng UEL SmartAttend

Phần mềm điểm danh sinh viên bằng mã QR động, nhập danh sách lớp trực tiếp từ file Excel/CSV.
Chạy trên máy tính của giảng viên, chỉ cần **một file `UEL-SmartAttend.exe`**, không phải cài thêm gì.
Bật **chế độ 4G** thì sinh viên dùng **4G hay Wi-Fi nào cũng điểm danh được**, không cần chung Wi-Fi
với giảng viên (xem **mục 6**).

---

## 1. Khởi động phần mềm

### Cách 1 — File `UEL-SmartAttend.exe` (khuyên dùng)

1. Tải `UEL-SmartAttend.exe` ở mục **Releases** trên GitHub, để ở đâu cũng được (Desktop, USB…).
2. Nhấp đúp để chạy. Lần đầu của mỗi phiên bản mất vài giây để giải nén.
3. Windows có thể hiện **"Windows protected your PC"** (SmartScreen) vì file chưa được ký số:
   bấm **More info** → **Run anyway**.
4. Nếu Windows hỏi *"Allow PowerShell to communicate on these networks"* → bấm **Allow**.
5. Trình duyệt tự mở trang giảng viên tại `http://localhost:8080`.
   Cửa sổ đen hiển thị các địa chỉ, ví dụ:

   ```
   Teacher page (PC) : http://localhost:8080
   LAN address       : http://192.168.1.25:8080 (cung Wi-Fi)
   Internet address  : https://abc-xyz.trycloudflare.com
   ```

   Dòng **Internet address** có khi chế độ 4G đang bật (mặc định bật, xem mục 6). Mã QR tự dùng
   địa chỉ này; nếu đường hầm mở chậm, trang giảng viên tự chuyển sang khi có.

6. **Giữ cửa sổ đen mở trong suốt buổi học.** Đóng cửa sổ này là mất kết nối với điện thoại
   (đường hầm Internet cũng tự tắt theo).

Dữ liệu của bản `.exe` (bản sao danh sách lớp trên server, cài đặt chế độ 4G) nằm ở
`%LOCALAPPDATA%\UEL-SmartAttend\data`. Dữ liệu điểm danh chính vẫn nằm trong trình duyệt
(xem mục 7 — *Mất dữ liệu điểm danh*). Chạy lại `.exe` khi đã có cửa sổ đang chạy thì phần mềm
chỉ mở lại trang giảng viên, không chạy thêm bản thứ hai.

### Cách 2 — Chạy từ mã nguồn

Tải mã nguồn, nhấp đúp **`Chay-App-Diem-Danh.bat`**. Cách này cần cài `cloudflared` một lần
(`winget install --id Cloudflare.cloudflared`) mới dùng được chế độ 4G.

> Không nên mở trực tiếp file `index.html` bằng cách nhấp đúp: khi đó mã QR tạo ra địa chỉ
> `file:///...` và điện thoại **không thể quét được**. Hãy chạy file `.exe` hoặc `.bat`.

---

## 2. Nhập danh sách sinh viên từ Excel

Bấm **📥 Nhập File Excel / CSV Lớp Học** ở thanh bên trái, chọn file.

### Định dạng được hỗ trợ

| Định dạng | Ghi chú |
|---|---|
| `.xlsx` | Đọc trực tiếp, không cần mạng, không cần cài thêm gì |
| `.csv`, `.txt` | Tự nhận dấu phẩy `,`, chấm phẩy `;`, tab; tự nhận UTF-8 hoặc ANSI |
| `.xls` (Excel 97–2003) | Chưa đọc trực tiếp — mở bằng Excel rồi **Lưu thành .xlsx** hoặc **.csv** |

### Cột cần có

Tối thiểu phải có **MSSV** và **Họ tên**:

- Cột MSSV: `MSSV`, `Mã SV`, `Mã sinh viên`, `MSV`, `Mã số sinh viên`…
- Cột họ tên: `Họ và tên`, `Họ tên`, `Họ lót` + `Tên`, `Họ đệm` + `Tên`…
- Cột tùy chọn: `STT`, `Lớp SV`, `Ngày sinh`, `Ghi chú`.

Phần mềm tự nhận diện dòng tiêu đề, không cần đặt đúng thứ tự cột. File mẫu của trường
(`sample-class.csv`) có cấu trúc:

```
STT | Mã SV | Lớp SV | Họ lót | Tên | Ngày sinh
1   | K269990001 | K26409B | Phan Hoài Khánh | Mai | 21/02/2008
```

### Thông tin học phần được tự đọc

Nếu file có các dòng như mẫu của trường, phần mềm tự điền:

- Học phần, Lớp học phần
- Học kỳ, Năm học, Khóa học, Hệ
- Thời gian bắt đầu / kết thúc
- Thứ, Tiết học, Phòng học

File chỉ có danh sách MSSV + họ tên vẫn dùng được; khi đó phần mềm tạo 10 buổi học bắt đầu
từ hôm nay, thầy/cô có thể sửa lại bằng nút **➕ Thêm buổi học** hoặc tạo lớp mới.

### Xem trước và xác nhận

Sau khi chọn file, phần mềm hiện bảng **Kiểm tra danh sách nhập từ Excel**:

- Học phần, mã lớp, lịch học, sĩ số, số buổi
- Cảnh báo (nếu có): dòng thiếu họ tên, MSSV trùng, không thấy ngày bắt đầu…
- Bảng xem trước 8 sinh viên đầu tiên

Bấm **✅ Xác nhận nhập lớp** để hoàn tất.

### Nhập lại cùng một lớp

Nếu mã lớp học phần đã tồn tại, phần mềm **giữ nguyên dữ liệu điểm danh cũ** và chỉ cập nhật
lại danh sách sinh viên theo file mới. Rất tiện khi danh sách lớp thay đổi giữa học kỳ.

### Xóa lớp học phần

Có 2 cách:

- Rê chuột vào thẻ lớp ở thanh bên trái → bấm biểu tượng **🗑** ở góc thẻ.
- Chọn lớp → bấm **🗑 Xóa lớp** trên banner lớp học (cạnh nút 🔄).

Phần mềm hỏi xác nhận, cho biết sĩ số, số buổi và **số lượt điểm danh sẽ mất theo**. Nếu lớp đã
có điểm danh, nên bấm **📊 Xuất Excel Điểm Danh** trước để lưu lại.

Sau khi xóa, thông báo ở góc màn hình có nút **↩ Hoàn tác** trong khoảng **10 giây** — bấm để lấy
lại lớp cùng toàn bộ điểm danh. Hết 10 giây thì không khôi phục được nữa (trừ khi đã xuất Excel
rồi nhập lại). Xóa lớp cuối cùng thì phần mềm hiện lại lớp mẫu.

Lớp đã xóa cũng tự biến mất khỏi server, nên mã QR cũ của lớp đó không dùng được nữa.

### Sinh viên ngoài danh sách Excel

Mặc định phần mềm **chặn** MSSV không có trong danh sách đã nhập (tránh điểm danh hộ).
Nếu lớp có sinh viên đăng ký bổ sung, mở **⚙️ Cài Đặt Thời Gian QR** và tích:

> ☑ Cho phép MSSV ngoài danh sách Excel được tự thêm vào lớp

Sinh viên được thêm sẽ có nhãn **Bổ sung** trong danh sách.

**Giảng viên tự thêm** (SV không có trong Excel, hoặc không quét được mã QR): bấm
**➕ Thêm SV ngoài danh sách** phía trên bảng điểm danh, nhập MSSV + Họ tên (lớp SV không bắt
buộc) và chọn trạng thái cho buổi đang chọn — *Có mặt*, *Đi trễ*, *Vắng có phép*, *Vắng không
phép*, hoặc chỉ thêm vào danh sách. Cách này không cần bật ô cho phép ở trên. MSSV đã có trong
lớp sẽ bị báo trùng.

---

## 3. Cài đặt thời gian mã QR và thời gian sinh viên điền thông tin

Bảng cài đặt mở bằng một trong ba cách:

1. Nút **⚙️ Cài Đặt Thời Gian QR** ở thanh bên trái.
2. Bấm badge **⚙️ Cài đặt thời gian: QR 5s • Điền 45s** trên banner lớp học.
3. Trong bảng QR đang chiếu, bấm **⚙️ Cài đặt thời gian**.

![Bảng cài đặt thời gian](huong-dan-cai-dat-thoi-gian.png)

Bảng cài đặt có 2 mục chính:

### ⏱️ Chu kỳ tự đổi mã QR

- Khoảng cho phép: **2 – 600 giây**, mặc định **5 giây**.
- Bấm nhanh các nút `3s`, `5s`, `10s`, `20s`, `30s`, `60s` hoặc gõ số trực tiếp.
- Mã QR đổi ngay khi thay đổi; mã mới sinh ra mang theo đúng chu kỳ này.
- Khuyến nghị **10–30 giây** cho lớp đông: đủ thời gian để sinh viên mở camera, vẫn chống
  chia sẻ mã qua ảnh chụp.

### ✍️ Thời gian sinh viên điền Họ tên & MSSV

- Khoảng cho phép: **5 – 900 giây**, mặc định **45 giây**.
- Đây là thời gian **sau khi quét đúng mã QR** để sinh viên nhập MSSV + họ tên và bấm gửi.
- Trên điện thoại sinh viên có thanh đếm ngược và thanh tiến trình đổi màu
  xanh → vàng → đỏ; hết giờ thì phải quét lại mã mới.
- Khuyến nghị **60–120 giây** nếu lớp đông hoặc mạng chậm.

### Hai thông số này khác nhau thế nào?

Ví dụ: chu kỳ QR **10 giây**, thời gian điền **60 giây**.

1. Mã QR trên màn hình đổi 10 giây một lần (chống chụp ảnh gửi bạn bè).
2. Sinh viên quét một mã bất kỳ đang hiển thị — mã đó chỉ cần còn hiệu lực lúc quét.
3. Sau khi quét, sinh viên có **60 giây** để điền thông tin, không bị ảnh hưởng bởi việc mã
   trên màn hình đã đổi — **không bị văng ra** khi mã mới hiện lên.
4. Mạng chậm: điện thoại có thêm **ít nhất 30 giây** (hoặc 1 chu kỳ QR nếu dài hơn) để tải xong
   trang sau khi mã đổi. Ảnh chụp mã cũ hơn mức đó bị từ chối.

### ⏸ Tạm dừng

Trong bảng QR, bấm **Tạm dừng** ở thanh cài đặt nhanh ngay dưới mã QR để giữ nguyên mã
trên màn hình (ví dụ đang giải thích bài). Sinh viên vẫn quét được mã đang dừng.
Bấm **▶ Tiếp tục** để mã đổi lại bình thường. Nút này hữu ích khi cần chiếu một mã cố định
trong thời gian ngắn.

### Lưu ý

- Cài đặt được **lưu tự động** trong trình duyệt và hiển thị ở banner lớp học
  (`QR 10s • Điền 60s`).
- Nếu chu kỳ quá ngắn (2–3 giây), sinh viên mở camera chậm có thể bị báo hết hạn — khi đó
  tăng chu kỳ hoặc tăng thời gian điền.
- Điện thoại sinh viên **chạy sai giờ cũng không sao**: trang sinh viên lấy giờ của máy giảng viên
  để kiểm tra mã. Chỉ cần đồng hồ **máy giảng viên** đúng giờ.

---

## 4. Điểm danh

1. Chọn **lớp** ở thanh bên trái, chọn **buổi học** ở dải ngày.
2. Bấm **📲 Tạo Mã QR Điểm Danh** và chiếu mã lên màn hình/projector.
3. Sinh viên dùng điện thoại quét mã, nhập **MSSV + Họ tên** (có gợi ý, xem bên dưới), điền
   **Điểm cộng (nếu có)**, chọn hình thức (Có mặt / Đi trễ / Vắng có phép) rồi bấm **Gửi Điểm Danh Ngay**.
4. Danh sách sinh viên vừa điểm danh hiện ngay bên phải bảng QR, kèm âm báo và thông báo.
5. Bảng điểm danh chính cập nhật trạng thái, giờ quét và mã QR đã dùng.

### Gợi ý tên / MSSV khi nhập

Để sinh viên điền nhanh, form có **gợi ý từ danh sách lớp**:

- Gõ từ **2 ký tự** trở lên vào ô **MSSV** (ví dụ `0905`) hoặc ô **Họ và tên** (ví dụ `tran dat`)
  → hiện tối đa 6 sinh viên khớp.
- Ô họ tên **không cần gõ dấu** và gõ đầu từ bất kỳ cũng được: `nguyen do` ra *Võ Phương Bảo Thuận*.
- Chạm vào một gợi ý là **điền luôn cả MSSV và Họ tên**, chỉ còn bấm Gửi.
- Trên máy tính có thể dùng phím ↑ ↓ rồi Enter để chọn.

> Vì có gợi ý, ai mở được form cũng thấy tên + MSSV các bạn trong lớp khi gõ thử. Mã QR vẫn
> đổi liên tục và có giới hạn thời gian điền, nên người ở ngoài lớp không tự mở form được.

### Điểm cộng

![Ô điểm cộng trên form sinh viên](huong-dan-diem-cong.png)

- Trong form sinh viên có ô **Điểm cộng (nếu có)**, cho phép **0 – 10** (ví dụ `0.5`, `1`, `2`).
  Sinh viên có thể để trống.
- Bảng điểm danh của giảng viên có thêm cột **Điểm cộng** cho từng buổi; giảng viên có thể
  sửa lại hoặc xóa số sinh viên đã nhập.
- Bảng **Tổng hợp toàn khóa** có cột **Tổng điểm cộng**.
- File Excel xuất ra có cột **Tổng điểm cộng**.
- Điểm cộng được lưu riêng, không làm thay đổi trạng thái Có mặt / Đi trễ / Vắng.

Các thao tác của giảng viên:

- Bấm trực tiếp **Có mặt / Đi trễ / Vắng có phép / Vắng KP** để sửa trạng thái.
- Ghi chú lý do vào ô ghi chú của từng sinh viên.
- **Đánh dấu SV chưa quét là Vắng không phép** khi kết thúc buổi.
- **Tất cả Có mặt** để điểm danh nhanh.
- **Xóa điểm danh buổi này** nếu cần làm lại.
- **Xuất Excel Điểm Danh** để lưu bảng tổng hợp.

### Kiểm tra nhanh trên máy tính

- **🧑‍🎓 Mở Form Sinh Viên**: mở cổng sinh viên trong tab mới để thử.
- Trong bảng QR có ô **Giả lập Sinh viên quét mã** và nút **🎲 Điền mẫu 1 SV** để thử nhanh.

---

## 5. Xuất Excel

Bấm **📊 Xuất Excel Điểm Danh**. File `.xlsx` được tạo ngay trên máy, không cần mạng, gồm:

- Sheet **DiemDanh**: STT, MSSV, lớp, họ lót, tên, ngày sinh, trạng thái từng buổi,
  số buổi có mặt/trễ/vắng, **tổng điểm cộng**, điểm chuyên cần gợi ý, ghi chú.
- Sheet **CauHinh**: chu kỳ QR, thời gian điền, lớp học phần, thời điểm xuất.

---

## 6. Dùng qua Internet — sinh viên dùng 4G / Wi-Fi bất kỳ

Mạng Wi-Fi của trường thường chậm hoặc chặn các máy nói chuyện với nhau. Phần mềm dùng
**Cloudflare Tunnel** (miễn phí, không cần tài khoản) để mở một địa chỉ Internet dạng
`https://abc-xyz.trycloudflare.com` trỏ về máy giảng viên. Sinh viên quét QR bằng 4G hay
Wi-Fi nào cũng vào được.

**Tự kiểm tra và dự phòng:** trước khi đưa địa chỉ Internet vào mã QR, phần mềm tự thử mở địa
chỉ đó từ Internet. Trong lúc kiểm tra, mã QR dùng địa chỉ Wi-Fi. Nếu sau khoảng 75 giây địa chỉ
Cloudflare vẫn không mở được (ví dụ Cloudflare gặp sự cố), phần mềm tự chuyển sang dịch vụ
dự phòng **Pinggy** (miễn phí, không cần tài khoản, dùng `ssh` có sẵn trong Windows), địa chỉ
dạng `https://xxxx.free.pinggy.net`. Khi dùng Pinggy:

- Lần đầu mở, điện thoại sinh viên thấy trang cảnh báo tiếng Anh của Pinggy (*"Caution: Make sure
  you trust this website…"*): bấm nút đỏ **Enter site** là vào form điểm danh. Nên dặn sinh viên
  trước.
- Đường hầm miễn phí chỉ dùng được 60 phút, nên phần mềm **tự gia hạn ở phút ~54**: mở địa chỉ
  mới, kiểm tra xong mới đổi mã QR, địa chỉ cũ vẫn chạy thêm 3 phút cho sinh viên đang nhập dở.
  Sau khi đổi, sinh viên mới quét có thể gặp lại trang cảnh báo một lần.
- **Luôn ưu tiên Cloudflare:** trong lúc dùng Pinggy, cứ khoảng 5 phút phần mềm lại thử mở
  Cloudflare (Pinggy vẫn chạy bình thường trong lúc thử). Cloudflare ổn lại thì mã QR tự chuyển về
  Cloudflare; địa chỉ Pinggy chạy thêm 3 phút cho sinh viên đang nhập dở rồi tắt.

### Bật / tắt chế độ 4G

Mở **⚙️ Cài Đặt Thời Gian QR** → công tắc **📶 Cho sinh viên điểm danh bằng 4G / Wi-Fi bất kỳ**.

- **Bật** (mặc định): phần mềm mở đường hầm, mã QR tự chuyển sang địa chỉ
  `https://…trycloudflare.com`. Sinh viên dùng 4G hay Wi-Fi nào cũng được.
- **Tắt**: đóng đường hầm, mã QR dùng địa chỉ Wi-Fi (LAN). Sinh viên phải chung Wi-Fi với máy
  giảng viên. Hợp khi máy giảng viên không có Internet, hoặc không muốn mở ra Internet.
- Lựa chọn được **ghi nhớ** cho các lần chạy sau.
- Chỉ trang giảng viên mở **trên chính máy đang chạy phần mềm** mới bật/tắt được.

Bản `.exe` có sẵn `cloudflared` bên trong, không cần cài thêm.

Công tắc nằm trong bảng cài đặt ở **mục 3** (xem ảnh minh họa ở đó).

Dòng trạng thái dưới công tắc:

| Trạng thái | Ý nghĩa |
|---|---|
| 🟢 Đang bật • Địa chỉ Internet (Cloudflare): `https://...` | Đã kiểm tra mở được từ Internet, mã QR dùng địa chỉ này |
| 🟢 … (Pinggy) … dịch vụ dự phòng | Cloudflare đang lỗi, đang dùng dịch vụ dự phòng |
| 🟡 Đang mở địa chỉ Internet… | Đang chờ dịch vụ cấp địa chỉ (5–30 giây) |
| 🟡 Đã có địa chỉ, đang kiểm tra… | Đang thử mở địa chỉ từ Internet; tạm thời mã QR dùng Wi-Fi |
| ⚪ Đang tắt | Chế độ 4G tắt, sinh viên phải cùng Wi-Fi |
| 🟠 Không mở được địa chỉ Internet | Máy giảng viên mất Internet hoặc bị chặn — tắt rồi bật lại để thử lại |
| 🟠 Không tìm thấy cloudflared.exe | Chỉ gặp khi chạy từ mã nguồn mà chưa cài `cloudflared` |

### Lưu ý khi dùng Internet

- Địa chỉ Internet **đổi mỗi lần chạy lại** phần mềm hoặc tắt/bật công tắc (Pinggy còn tự
  gia hạn sang địa chỉ mới mỗi ~54 phút). Mã QR tự lấy địa chỉ mới; chỉ cần đừng gửi link cũ cho sinh viên.
- Tắt rồi bật công tắc 📶 = thử lại từ đầu, bắt đầu bằng Cloudflare.
- Máy giảng viên vẫn cần có Internet (Wi-Fi trường, hotspot điện thoại…). Mỗi thao tác của sinh
  viên chỉ gửi rất ít dữ liệu nên mạng chậm vẫn dùng được.
- Nếu thầy/cô tự gõ một địa chỉ khác (ví dụ ngrok: `ngrok http 8080` → `https://....ngrok-free.app`)
  vào ô **Địa chỉ máy chủ trong mã QR**, phần mềm giữ nguyên địa chỉ đó, không tự thay.
- Từ Internet, người ngoài **chỉ mở được form điểm danh**: không sửa được danh sách lớp, không xem
  được dữ liệu điểm danh, không mở được các file khác trong thư mục.
- **Không** upload thư mục lên web tĩnh (GitHub Pages, Netlify…): app cần `server.ps1` chạy trên
  máy giảng viên để đồng bộ danh sách lớp và nhận điểm danh.
- Muốn tắt chế độ Internet: tắt công tắc 📶 — phần mềm ghi nhớ cho các lần sau.

---

## 7. Sự cố thường gặp

### Điện thoại quét mã nhưng không mở được trang

**Đang dùng địa chỉ Internet (`https://...trycloudflare.com` hoặc `https://...pinggy.net`):**

- Điện thoại báo **"không tìm thấy địa chỉ"**: thường do địa chỉ chưa mở được từ Internet.
  Bản mới chỉ đưa địa chỉ vào mã QR sau khi đã tự kiểm tra, nên hãy chiếu lại mã QR hiện tại.
  Nếu sinh viên đã thử địa chỉ hỏng, điện thoại có thể nhớ lỗi vài phút — mở lại bằng mã QR mới
  (địa chỉ mới) là được.
- Kiểm tra cửa sổ đen còn mở và máy giảng viên còn Internet.
- Nếu vừa chạy lại phần mềm hoặc tắt/bật công tắc 4G, địa chỉ đã đổi: chiếu lại mã QR mới
  (mã cũ trỏ địa chỉ cũ).
- Xem dòng trạng thái dưới công tắc 📶 (mục 6). Báo 🟠 thì kiểm tra Internet của máy giảng viên,
  rồi tắt và bật lại công tắc.

**Đang dùng địa chỉ LAN (`http://192.168...`, chế độ 4G tắt):**

- Kiểm tra điện thoại và máy tính **cùng một mạng Wi-Fi/LAN**; tắt 4G/5G trên điện thoại.
- Kiểm tra Windows Firewall đã cho phép PowerShell (bấm Allow khi hỏi).
- Một số mạng Wi-Fi của trường bật **AP isolation** (chặn thiết bị nói chuyện với nhau) —
  cách đơn giản nhất là bật chế độ 4G (mục 6).
- Địa chỉ trong mã QR **không được** là `localhost`/`127.0.0.1`.
- Nếu địa chỉ LAN hiện sai (ví dụ IP của card mạng ảo), gõ tay địa chỉ đúng vào ô
  **Địa chỉ máy chủ trong mã QR** rồi mã sẽ đổi theo.

### Báo "Không tìm thấy lớp học phần"

Đây là lỗi **đồng bộ danh sách lớp**, không liên quan đến thời gian 45 giây.
Thời gian 45 giây chỉ là thời gian sinh viên điền Họ tên & MSSV sau khi quét.

1. Trên máy giảng viên mở **⚙️ Cài đặt thời gian**, xem dòng trạng thái:
   - **🟢 Server đang có ... lớp / ... sinh viên**: danh sách đã đồng bộ.
   - **🔴 0 lớp** hoặc **🟠 không có lớp ...**: bấm **🔄 Đồng bộ lại danh sách lớp**.
2. Nếu app báo **"Server đang chạy bản cũ"**: đóng cửa sổ đen và chạy lại
   `UEL-SmartAttend.exe` (hoặc `Chay-App-Diem-Danh.bat`) bản mới.
3. Nhập/import lớp xong **mới tạo mã QR**. Mã QR cũ của lớp khác có thể trỏ sai mã lớp.
4. Nếu sinh viên dùng 4G/khác mạng: mã QR phải dùng địa chỉ `https://...trycloudflare.com`
   (mục 6), không dùng `192.168...`/`10...`.
5. Chỉ mở trang giảng viên (`http://localhost:8080`) trên **trình duyệt thường dùng** của thầy/cô.
   Mở bằng trình duyệt khác sẽ đẩy danh sách lớp của trình duyệt đó lên server và ghi đè danh sách
   đang có; mở lại trình duyệt thường dùng là danh sách tự được đẩy lên lại.
6. Sau khi đồng bộ, bảo sinh viên bấm **🔄 Thử lại** trên trang của họ (hoặc quét lại mã mới).

### Mã QR báo "đã hết hiệu lực"

- Mã vừa đổi — sinh viên bấm quét lại mã mới.
- Tăng **chu kỳ tự đổi mã** lên 10–30 giây.
- Tăng **thời gian SV điền** nếu sinh viên nhập chậm.
- Kiểm tra đồng hồ máy giảng viên (điện thoại lệch giờ không ảnh hưởng).
- Nếu là lỗi "không tìm thấy lớp", xem mục ngay trên.

### Báo "MSSV không có trong danh sách lớp"

- Kiểm tra lại MSSV trong file Excel đã nhập.
- Hoặc bật **Cho phép MSSV ngoài danh sách** trong **⚙️ Cài đặt thời gian QR** nếu lớp có sinh viên bổ sung.
- Hoặc giảng viên tự thêm bằng nút **➕ Thêm SV ngoài danh sách** (mục 2).

### Mở exe báo "Khong ghi duoc vao ..." hoặc cloudflared tắt liên tục

Windows đang chạy phần mềm với quyền bị giới hạn — thường do file `.exe` nằm trong một thư mục
được bảo vệ (ví dụ thư mục làm việc của công cụ AI / sandbox). Chép `UEL-SmartAttend.exe` ra
**Desktop** hoặc **Downloads** rồi chạy lại.

### Nhập Excel báo không đọc được sinh viên

- File phải có dòng tiêu đề chứa cột **MSSV/Mã SV** và **Họ và tên** (hoặc **Họ lót** + **Tên**).
- Nếu danh sách nằm ở sheet khác, phần mềm tự chọn sheet có nhiều sinh viên nhất; hãy đưa
  danh sách sang sheet riêng.
- File `.xls` cũ: mở bằng Excel → **Lưu thành .xlsx** hoặc **.csv**.
- Đóng file Excel trước khi nhập (một số file đang mở bị khóa).
- Có thể dùng file mẫu `sample-class.csv` trong thư mục để đối chiếu.

### Cổng 8080 bị chiếm

Phần mềm tự thử các cổng **8088**, **8090**. Địa chỉ đúng luôn hiện ở cửa sổ đen và trong ô
**Địa chỉ máy chủ trong mã QR**.

### Mất dữ liệu điểm danh

Bấm **♻️ Khôi phục điểm danh** trên trang giảng viên, rồi chọn một trong hai nguồn:

- **File Excel đã xuất** (`DiemDanh_….xlsx`): chọn được nhiều file cùng lúc. Lấy lại trạng thái, ghi
  chú và ngày sinh. Điểm cộng chỉ lấy lại được khi file có kết quả của **đúng một buổi**, vì file
  Excel chỉ ghi tổng điểm cộng.
- **Bản sao lưu tự động**: phần mềm tự ghi một bản đầy đủ ra máy vài giây sau mỗi thay đổi, giữ lại các
  bản cũ. Khi mở trang mà thấy thiếu kết quả so với bản sao lưu gần nhất, phần mềm sẽ báo.

Phần mềm cho xem trước, và chỉ điền vào ô **đang trống**: kết quả đang có không bị thay đổi.

Thư mục sao lưu của bản `.exe`: `%LOCALAPPDATA%\UEL-SmartAttend\data\backups`. Thư mục này có dữ liệu
sinh viên và chỉ nằm trên máy giảng viên, nên hãy chép sang nơi khác nếu đổi máy.

Các lưu ý khác:

- Dữ liệu được lưu trong trình duyệt (localStorage) trên máy giảng viên.
- Dữ liệu gắn với địa chỉ `http://localhost:8080`. Nếu trang giảng viên mở ở cổng khác
  (`:8088`, `:8090` — do cổng 8080 đang bị chiếm, ví dụ đang chạy **cả** `.bat` lẫn `.exe`)
  thì sẽ thấy danh sách trống: đóng hết các cửa sổ đen rồi chỉ chạy lại một bản. Dữ liệu cũ vẫn còn.
- Không xóa dữ liệu trình duyệt / không dùng chế độ ẩn danh.
- Nút **🔄** xóa hết các lớp và quay về lớp mẫu, không phải nút khôi phục. Bấm nhầm thì bấm **Hoàn tác**.
- Vẫn nên bấm **Xuất Excel** sau mỗi buổi để có thêm một bản.

---

## 8. Lưu ý an toàn và dữ liệu

- **Sinh viên chỉ điểm danh được.** Trang giảng viên chỉ mở được trên chính máy tính đang chạy
  phần mềm; điện thoại hay máy khác (kể cả cùng Wi-Fi) mở địa chỉ đó sẽ thấy màn hình
  *🔒 Trang giảng viên đã khóa*. Server cũng từ chối mọi thao tác của giảng viên (sửa danh sách
  lớp, nhận kết quả điểm danh, bật/tắt 4G) đến từ máy khác.

- Khi dùng địa chỉ Internet, ai có link cũng mở được form điểm danh và thấy danh sách tên + MSSV
  của lớp (để gợi ý). Họ **không** sửa được danh sách lớp, không xem được dữ liệu điểm danh.
  Đóng cửa sổ đen sau buổi học là đường hầm tắt theo; mỗi lần chạy lại địa chỉ đổi mới.
- Ngày sinh và kết quả điểm danh **không** được gửi cho điện thoại sinh viên. Bản sao lưu tự động có các
  thông tin này nhưng chỉ ghi trên máy giảng viên; máy khác và Internet không đọc được.
- Thư mục `Others` không bao giờ được server phục vụ, kể cả trong mạng LAN.
- Danh sách lớp được gửi lên server và lưu thêm một bản `_server-state.json` để không mất khi
  khởi động lại server. Dữ liệu điểm danh chính vẫn nằm trong trình duyệt máy giảng viên.
- Mã QR có mã xác thực riêng cho từng lớp/buổi/chu kỳ; máy giảng viên kiểm tra lại trước khi
  ghi nhận, nên ảnh chụp mã quá cũ hoặc mã giả sẽ bị bỏ qua.
- Đây là công cụ hỗ trợ điểm danh, không phải hệ thống chống gian lận tuyệt đối.

---

## 9. Danh sách file

| File | Chức năng |
|---|---|
| `UEL-SmartAttend.exe` | Bản đóng gói (tải ở Releases): chứa toàn bộ phần mềm + `cloudflared` |
| `packaging\` | Mã nguồn trình khởi chạy `.exe` (`Launcher.cs`), icon, script build (`build.ps1`) |
| `Chay-App-Diem-Danh.bat` | Chạy từ mã nguồn: khởi động server và mở trang giảng viên |
| `THIRD-PARTY-NOTICES.txt` | Giấy phép phần mềm bên thứ ba (cloudflared — Apache 2.0) |
| `server.ps1` | Server HTTP, tự mở Cloudflare Tunnel, đồng bộ danh sách, nhận điểm danh, lưu trạng thái |
| `_server-state.json` | File tự tạo: bản lưu danh sách lớp để server khởi động lại không mất |
| `index.html` | Giao diện giảng viên + cổng sinh viên + các bảng cài đặt |
| `styles.css` | Giao diện |
| `app.js` | Logic quản lý lớp, điểm danh, cài đặt thời gian |
| `qr-generator.js` | Tạo mã QR (SVG) không cần thư viện ngoài |
| `qr-token.js` | Sinh mã xác thực theo chu kỳ, kiểm tra hiệu lực |
| `import-parser.js` | Đọc Excel `.xlsx`/CSV offline, nhận diện danh sách |
| `xlsx-writer.js` | Xuất file Excel `.xlsx` offline |
| `sample-class.csv` | File mẫu danh sách lớp của trường |
| `huong-dan-cai-dat-thoi-gian.png` | Ảnh minh họa bảng cài đặt thời gian |
| `huong-dan-diem-cong.png` | Ảnh minh họa ô điểm cộng trên form sinh viên |
| `attendance-core.js`, `stats-engine.js`, `excel-export.js` | Ghi nhận điểm danh, thống kê, xuất Excel |
| `tests\` | Bộ kiểm thử tự động (`node --test tests/*.test.js`) |
| `Others\` | (Chỉ trên máy giảng viên, không có trên GitHub) file không thuộc phần mềm |

Chúc thầy/cô có một buổi học suôn sẻ!

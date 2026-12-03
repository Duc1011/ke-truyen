# Sửa lỗi sau đợt nâng cấp Kệ Truyện

## Bối cảnh
Đợt nâng cấp theo `PROMPT-nang-cap.md` đã xong; xem `STATUS.md`, bộ test qua 25/25. Lần review sau đó tìm ra các vấn đề bên dưới. Hãy sửa đúng thứ tự, và tiếp tục tuân thủ mọi nguyên tắc ở mục 2 của `PROMPT-nang-cap.md`: giữ bảo mật, UI tiếng Việt, không thêm framework, không làm mất dữ liệu, test không dùng Internet thật, migration phải có sao lưu. Xong mỗi việc thì chạy `npm test` cho xanh rồi mới làm việc tiếp theo.

## Việc 1 — Sửa số "chương chưa đọc" cho thư viện cũ và truyện thêm giữa chừng
**Vấn đề (đã tái hiện được):** DB của bản 1.0.0 có một truyện đang đọc Chương 150/200. Sau khi nâng cấp, thẻ truyện hiện "Còn 200 chương chưa đọc". Nguyên nhân: migration 4 đặt `unread_count = json_array_length(chapters)` nhưng không đánh dấu các chương nằm trước vị trí đang đọc. Thêm truyện từ link của một chương giữa chừng cũng bị y như vậy.

**Yêu cầu:**
1. Thêm migration 7:
   - Thêm cột `origin` vào bảng `read_chapters`: `TEXT NOT NULL DEFAULT 'reading' CHECK(origin IN ('reading', 'manual'))`.
   - Với mỗi truyện có `progress.url`, chỉ xử lý khi nhận diện được số của chương đang đọc và số của các chương trong danh sách (dùng `chapterKey` trong `model.js`, export ra nếu cần). Khi đó, đánh dấu đã đọc mọi chương **cùng loại** (chapter/episode/volume) có số **nhỏ hơn** chương đang đọc, với `origin = 'manual'`. Không đánh dấu chính chương đang đọc.
   - Nếu không nhận diện được số thì bỏ qua truyện đó. Không được đoán theo thứ tự trong mảng, vì danh sách có thể đang xếp mới nhất trước.
   - Tính lại `unread_count` cho mọi truyện.
2. Khi lưu truyện mới từ link của một chương giữa chừng, form xem trước có thêm ô "Đánh dấu các chương trước là đã đọc", mặc định bật nếu chương đó không phải chương đầu. Nếu ô này bật, đánh dấu theo đúng quy tắc của migration, với `origin = 'manual'`.
3. Test:
   - Tạo DB đúng định dạng 1.0.0 (không có `user_version`) gồm 200 chương, tiến độ ở Chương 150. Mở bằng `Library` thì `unreadCount` phải bằng 51 và Chương 150 không bị đánh dấu.
   - Danh sách chương không nhận diện được số thì không đánh dấu gì.
   - Thêm truyện từ link Chương 3 của trang mẫu, để ô đánh dấu bật: Chương 1–2 phải được đánh dấu.

## Việc 2 — Thống kê không tính các chương đánh dấu tay
**Vấn đề:** "Đánh dấu đã đọc tới đây" ghi `read_at = bây giờ` cho mọi chương, nên đánh dấu 150 chương là cột tuần này trên biểu đồ nhảy lên 150. Phần backfill ở Việc 1 cũng sẽ gây ra hiện tượng này nếu không xử lý.

**Yêu cầu:**
1. Đổi thành `library.markRead(id, urls, read, origin)`:
   - tự đánh dấu khi đọc tới 90% hoặc khi chuyển sang chương sau → `'reading'`;
   - "Đánh dấu đã đọc tới đây" → `'manual'`.
2. Nếu một chương đang có bản ghi `manual` và sau đó được đọc thật, nâng bản ghi thành `reading` và cập nhật `read_at` (dùng `ON CONFLICT ... DO UPDATE ... WHERE origin = 'manual'`).
3. `readingStatistics` chỉ đếm các bản ghi `origin = 'reading'`. Số chương chưa đọc vẫn tính cả hai loại.
4. Xuất/nhập JSON: thêm trường tuỳ chọn `origin` cho mỗi phần tử trong `readChapters`, giữ nguyên `version: 1`. File cũ không có `origin` thì coi là `'reading'`.
5. Test:
   - đánh dấu tay 150 chương thì biểu đồ tuần này không đổi;
   - đọc thật một chương đã đánh dấu tay thì biểu đồ tăng 1;
   - xuất rồi nhập lại vẫn giữ đúng `origin`.

## Việc 3 — Nhật ký phải ghi được lý do lỗi
**Vấn đề:** `logger.js` chỉ ghi `error.code`. Phần lớn lỗi JavaScript không có `code`, nên trong log chỉ có câu mô tả ngữ cảnh, không có nguyên nhân.

**Yêu cầu:**
1. Ghi thêm `name` và `message` của lỗi; `message` cắt tối đa 200 ký tự.
2. Trong `message`, mọi URL http(s) chỉ giữ origin + path (bỏ query và hash). Không ghi stack, vì stack chứa đường dẫn trên máy người dùng.
3. Test đơn vị:
   - lỗi có `message` chứa URL kèm query: dòng log có `message` nhưng không còn query;
   - lỗi không có `code` vẫn ghi được `name` và `message`;
   - xoay vòng file log vẫn hoạt động.

## Việc 4 — Không đánh dấu đã đọc hay gợi ý chương sau quá sớm trên trang tải ảnh dần
**Vấn đề:** `assessReader` dựa vào tỉ lệ `y / range`. Với trang lazy-load, `range` tăng dần trong lúc cuộn, nên tỉ lệ có thể chạm 90% hoặc mốc "gần cuối" khi mới đọc nửa chương. Nếu đang bật tự chuyển chương, app có thể nhảy chương sớm.

**Yêu cầu:**
1. `getPosition` trả thêm số ảnh chưa tải xong nằm trong hoặc ngay dưới khung nhìn, ví dụ các `img` có `!complete` và `top < innerHeight * 2`.
2. Trong `main.js`, chỉ coi trang là "ổn định" khi đủ cả hai điều kiện:
   - `range` không đổi quá 1% qua ít nhất 2 lần đo liên tiếp (khoảng 2 giây);
   - không còn ảnh nào đang tải gần khung nhìn.
3. Đánh dấu đã đọc (mốc 90%), hiện thanh "Chương sau" và đếm ngược tự chuyển chương đều phải chờ trang ổn định. Tải trước (mốc 30%) giữ nguyên.
4. Thêm một trang mẫu trong `test/fixtures.js` mô phỏng lazy-load: khi cuộn gần cuối thì nối thêm ảnh, ảnh không khai báo chiều cao. Test:
   - cuộn tới đáy phần đã tải: chưa đánh dấu, chưa hiện "Chương sau";
   - đợt ảnh cuối đã tải xong và cuộn hết: lúc này mới đánh dấu và hiện gợi ý;
   - khi bật tự chuyển chương, app không nhảy chương sớm.

## Việc 5 — Chế độ ban đêm nhẹ hơn
**Vấn đề:** `readerCSS` đặt `filter` lên thẻ `html`. Cách này có thể nặng và gây giật trên trang truyện dài nhiều ảnh.

**Yêu cầu:**
1. Thay bằng lớp phủ chỉ dùng CSS, ví dụ `html::after` với `position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;`, nền màu ấm bán trong suốt và `mix-blend-mode: multiply` (có thể thêm một lớp tối nhẹ). Mức `warmth` từ 0 đến 100 phải cho cảm giác tương đương bản cũ.
2. Lớp phủ không được làm đổi bố cục, không chặn click hay cuộn, và phải gỡ sạch khi tắt (giữ cơ chế `removeInsertedCSS` hiện có).
3. Test: khi bật chế độ ban đêm, phần tử nằm dưới lớp phủ vẫn click được, và `getComputedStyle(document.documentElement).filter === 'none'`.

## Việc 6 — Phiên bản, đóng gói và test chạy được trên nhiều máy
1. Nâng `version` trong `package.json` (và lockfile) lên `1.1.0`.
2. `scripts/package-win.js`: khi build, xoá thêm các file `Ke-Truyen-*-win-x64.zip` cũ trong `release/`, chỉ giữ zip của phiên bản hiện tại.
3. `test/fixtures.js` đang cho server "localhost" nghe ở `::`. Máy không có IPv6 sẽ gặp lỗi `EAFNOSUPPORT`, làm treo cả bộ test. Sửa lại: thử `::` trước, nếu gặp `EAFNOSUPPORT` hoặc `EADDRNOTAVAIL` thì chuyển sang `127.0.0.1`.
4. Chạy lại `npm run package:win`, rồi ghi kích thước và SHA-256 của file zip mới vào `STATUS.md`.

## Việc 7 — Danh sách kiểm tra thủ công
Thêm vào `STATUS.md` mục "Kiểm tra thủ công trên Windows" dạng checklist, gồm:
- thông báo chương mới (bấm vào phải mở đúng truyện);
- khay hệ thống (đóng cửa sổ thì thu xuống khay, menu Thoát hoạt động);
- khởi động cùng Windows;
- bookmarklet `ke-truyen://` bấm từ Chrome/Edge thật;
- chạy bản zip trên một máy Windows khác;
- chế độ ban đêm và tự chuyển chương trên một nguồn truyện thật có lazy-load.

Không tự đánh dấu các mục này là đã làm.

## Không làm trong đợt này
- Không tách `ui.js` và `main.js` thành nhiều file.
- Không đổi cơ chế tải trước chương sau.

## Báo cáo khi xong
Thêm vào `STATUS.md` mục "Đợt sửa lỗi", gồm:
- thay đổi theo từng file;
- nội dung migration 7;
- các test mới và kết quả `npm test`;
- kích thước và SHA-256 của zip mới;
- những gì còn phải kiểm tra thủ công.

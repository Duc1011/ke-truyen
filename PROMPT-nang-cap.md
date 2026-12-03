# Nâng cấp ứng dụng "Kệ Truyện" — yêu cầu chi tiết

## 1. Bối cảnh
Bạn làm việc trên mã nguồn của **Kệ Truyện**, ứng dụng desktop Windows (tiếng Việt) để lưu link truyện tranh từ website, đọc ngay trong app và mở lại đúng chương, đúng vị trí đang đọc.

- Nền tảng: Electron 45.6.0, Node.js ≥ 24, SQLite qua `node:sqlite` (`DatabaseSync`). Kiểm thử E2E bằng `playwright-core` + `node --test`. Đóng gói portable bằng `scripts/package-win.js` (dùng `resedit` để nhúng icon và tên vào exe).
- Cấu trúc:
  - `src/main.js`: tiến trình chính, gồm cửa sổ, IPC (`app:*`), luồng thêm truyện/xem trước/đọc và lưu tiến độ.
  - `src/browser.js`: `BrowserPage` (bọc `WebContentsView`), `fetchCover`, `decodeCover`.
  - `src/inspect-page.js`, `src/chapter-catalog.js`: các hàm chạy trong isolated world của trang để nhận diện metadata, danh sách chương, phân trang và nút tải thêm. Các hàm này được serialize bằng `fn.toString()`, nên KHÔNG được tham chiếu biến hay hàm bên ngoài.
  - `src/library.js`: lớp `Library` với các bảng `books`, `links`, `settings`. Chương đang lưu dạng JSON trong cột `books.chapters`.
  - `src/model.js`: chuẩn hoá URL (`address`, `linkKey`), nhận diện và sắp xếp chương.
  - `src/reader-format.js`: chặn quảng cáo, CSS ẩn quảng cáo, xử lý riêng cho TruyenQQ.
  - `src/preload.js`: expose `window.shelf` qua `contextBridge`.
  - `src/ui/`: giao diện HTML/CSS/JS thuần. `ui.js` render bằng chuỗi HTML + `innerHTML`, không dùng framework.
  - `test/desktop.test.js`, `test/fixtures.js`, `test/network.js`: test với website mẫu trên localhost và hồ sơ dữ liệu tạm.

## 2. Nguyên tắc bắt buộc
1. Giữ nguyên các lớp bảo mật hiện có: `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, CSP trong `index.html`, kiểm tra `event.sender`/`senderFrame` trong IPC, chặn điều hướng và cửa sổ mới, từ chối quyền và tải xuống. Mọi IPC mới phải đi qua `routes()` hiện có và được thêm vào mảng `actions` trong `preload.js`.
2. Toàn bộ chữ hiển thị là tiếng Việt có dấu, ngắn gọn như UI hiện tại. Giữ phong cách thiết kế hiện có (biến CSS, giao diện sáng/tối).
3. Không thêm framework UI. Chỉ thêm dependency khi thật cần; được phép dùng `@electron/asar` và `@electron/fuses`. Biểu đồ thì tự vẽ bằng SVG, không thêm thư viện.
4. Không được làm mất hay hỏng dữ liệu người dùng. Đường dẫn DB giữ nguyên `%APPDATA%\Kệ Truyện\thu-vien.sqlite`. Mọi thay đổi schema phải đi qua hệ thống migration ở mục 4.1, và phải sao lưu DB trước khi migrate.
5. Test không được phụ thuộc Internet thật. Nếu cần trường hợp mới thì mở rộng website mẫu trong `test/fixtures.js`.
6. Làm TUẦN TỰ theo các giai đoạn bên dưới. Hết mỗi giai đoạn: chạy `npm test` cho xanh, cập nhật README nếu hành vi người dùng thay đổi, rồi báo cáo theo mục 12. Nếu yêu cầu nào mâu thuẫn với code thực tế, dừng lại hỏi, đừng tự đoán.

## 3. Giai đoạn 0 — Đóng gói và dọn dẹp
1. `scripts/package-win.js` đang dùng `mkdtempSync`, nên mỗi lần chạy lại tạo thêm một thư mục `release/build-xxxx` và không bao giờ xoá. Hiện đã dồn lại khoảng 2,6 GB. Cần sửa để:
   - xoá mọi `release/build-*` cũ khi bắt đầu;
   - build vào một thư mục cố định `release/Ke-Truyen-win-x64` (xoá trước khi build), tạo zip, và giữ thư mục này để chạy thử.
2. Trong `locales/` chỉ giữ `vi.pak` và `en-US.pak` (hiện có 55 file, khoảng 51 MB).
3. Đóng gói `src` cùng `package.json` rút gọn vào `resources/app.asar`, thay cho thư mục `resources/app`.
   - `window.setAppDetails({ appIconPath })` cần một file thật nằm ngoài asar. Đổi thành `appIconPath: process.execPath, appIconIndex: 0` vì icon đã được nhúng sẵn trong exe.
   - Kiểm tra lại rằng việc đọc ảnh bìa mẫu bằng `fs.promises.readFile` và `loadFile` vẫn chạy được trong asar.
4. Bật Electron fuses SAU bước `resedit`: tắt `RunAsNode`, `EnableNodeOptionsEnvironmentVariable`, `EnableNodeCliInspectArguments`; bật `OnlyLoadAppFromAsar`.
5. Tiêu chí: bản zip chạy được trên máy sạch; `release/` chỉ còn 1 thư mục build và 1 file zip; kích thước zip giảm.

## 4. Giai đoạn 1 — Hiệu năng và dữ liệu

### 4.1 Hệ thống migration
- Dùng `PRAGMA user_version`, với danh sách migration đánh số. Mỗi migration chạy trong transaction và chỉ chạy đúng một lần.
- Trước khi chạy migration, sao lưu DB thành `thu-vien.backup-v<số cũ>.sqlite` và giữ tối đa 3 bản.
- Chuyển việc thêm cột `catalogue` và `pruneForeignChapters()` thành migration chạy một lần. Hiện hàm này chạy ở MỖI lần khởi động.
- Mọi bảng hoặc cột mới ở các giai đoạn sau đều thêm qua migration.

### 4.2 Danh sách thư viện nhẹ
- Vấn đề: `library.list()` bị N+1 (`SELECT id` rồi gọi `get(id)` từng dòng), parse toàn bộ chương của mọi truyện, và gửi hết qua IPC mỗi lần về màn Thư viện.
- Thêm `library.summary()`: một query duy nhất, chỉ trả các trường màn thư viện cần: `id, title, author, hasCover, coverVersion, sourceUrl, progress (label, url), problem, catalogue, readAt, createdAt`, cộng các trường tính sẵn ở giai đoạn sau (số chương chưa đọc, số chương mới, trạng thái). KHÔNG trả `chapters`.
- `init` và `list` chuyển sang dùng `summary()`. Thêm IPC `get(id)` trả bản đầy đủ khi mở trang chi tiết hoặc trình đọc. Sửa `ui.js` (`updateBook`, `showDetails`, `action`) để phân biệt bản tóm tắt với bản đầy đủ.

### 4.3 Lưu tiến độ thưa hơn
- Vấn đề: `setInterval(flushReader, 450)` gọi JS vào trang mỗi 450 ms. Mỗi lần vị trí đổi, `saveProgress` lại gọi `get(id)` (parse toàn bộ chương) và mở transaction.
- Sửa:
  - Lấy mẫu vị trí khoảng 1 giây một lần khi đang đọc.
  - Chỉ ghi DB khi vị trí đứng yên từ 1 giây trở lên, hoặc khi đổi chương, rời trình đọc hay đóng app. Giữ nguyên cơ chế flush khi đóng app hiện có.
  - `saveProgress` chỉ chạy `SELECT progress FROM books WHERE id = ?`.
- Tiêu chí: test khôi phục vị trí cũ vẫn xanh. Thêm test đếm số lần ghi DB khi cuộn liên tục 5 giây; con số phải giảm rõ.

### 4.4 Ảnh bìa
- `decodeCover` đang xuất PNG. Đổi sang `canvas.toDataURL('image/webp', 0.85)`, và dùng PNG nếu trình duyệt không xuất được WebP.
- Bìa cũ trong DB vẫn là PNG, nên protocol `ke-truyen-cover` phải nhận diện MIME bằng magic bytes (PNG/WEBP/JPEG) thay vì cố định `image/png`. Sửa tương tự cho `preview-cover` trong `main.js`, chỗ đang hardcode `data:image/png`.
- Thêm cột `cover_updated_at` qua migration, dùng làm tham số `?v=` trong URL bìa. Header đổi thành `Cache-Control: public, max-age=31536000, immutable`.
- Thẻ `<img>` bìa: thêm `loading="lazy" decoding="async"` và khai báo kích thước để bố cục không bị giật.
- Tuỳ chọn: lúc rảnh thì chuyển dần bìa PNG cũ sang WebP.

### 4.5 Quét danh sách chương nhanh hơn
- Vấn đề: mỗi `lookup()` tạo một `WebContentsView` mới, trong khi `completeCatalogue` có thể gọi tới 32 lần liên tiếp.
- Sửa:
  - Dùng chung MỘT trang ẩn cho cả lượt quét, ví dụ `lookupSession()` trả về một hàm `lookup` dùng chung `BrowserPage` ẩn và đóng trang khi xong.
  - Trong `onBeforeRequest` của session `persist:reader`, huỷ các request `image`, `media`, `font` nếu `details.webContentsId` thuộc tập trang ẩn. Việc chặn này không được ảnh hưởng `fetchCover` (dùng `session.fetch`) và trang đọc đang hiển thị.
- Tiêu chí: test "thu đủ chương qua nút tải thêm, cuộn và phân trang" vẫn xanh. Đo thời gian quét trang mẫu nhiều trang trước và sau khi sửa.

### 4.6 Giao diện với truyện nhiều chương
- Trang chi tiết:
  - Hiện chương theo trang (100 chương mỗi lần + nút "Xem thêm") hoặc dùng virtual list.
  - Thêm ô tìm chương, so khớp không dấu như hàm `normalized()` hiện có.
  - Thêm nút "Mới nhất trước" (lưu lựa chọn vào `settings`) và nút "Tới chương đang đọc".
- Thanh công cụ trình đọc: chỉ dựng lại `<select>` chương khi danh sách thực sự đổi (so chữ ký gồm độ dài + URL chương đầu và cuối), không dựng lại ở mọi sự kiện `reader`.
- Ô tìm truyện ở thư viện: debounce khoảng 120 ms.
- Tiêu chí: với dữ liệu mẫu 2.000 chương, mở trang chi tiết và chuyển chương không bị treo.

### 4.7 Sửa so sánh URL không nhất quán
- Vấn đề: `main.js` so URL bằng `linkKey()`, còn `ui.js` so bằng `===` (`chapter.url === book.progress?.url`, `chapter.url === state.url`). Nếu nguồn chuyển hướng hoặc thêm dấu `/` cuối URL, nút chương trước/sau sẽ bị khoá và select hiện "Chọn chương".
- Sửa: main tính bằng `linkKey` rồi gửi kèm `chapterIndex` trong payload `reader`, và `progressIndex` trong bản đầy đủ của truyện. UI dùng các chỉ số này để tô sáng chương, chuyển chương trước/sau và chọn trong select.
- Test: chương có URL chuyển hướng sang bản có `/` cuối vẫn bật được nút chương sau.

### 4.8 Ghi log
- Tự viết một logger nhỏ, ghi vào `%APPDATA%\Kệ Truyện\logs\ke-truyen.log`, xoay vòng 3 file mỗi file 1 MB. Có các cấp info/warn/error, kèm thời gian và ngữ cảnh.
- Ở các chỗ quan trọng (IPC, lưu tiến độ, quét chương, tải bìa, migration), thay `catch {}` bằng log mức warn.
- KHÔNG ghi nội dung trang, cookie hay dữ liệu cá nhân. URL chỉ ghi origin + path.

## 5. Giai đoạn 2 — Quản lý thư viện

### 5.1 Màn Cài đặt
- Thêm mục "Cài đặt" ở thanh bên. Đây là chỗ chứa mọi tuỳ chọn của các giai đoạn sau, lưu trong bảng `settings`. Có nút "Mở thư mục nhật ký".

### 5.2 Xoá truyện (app hiện chưa có)
- IPC `remove(id)` theo kiểu xoá mềm: thêm cột `deleted_at` và ẩn truyện khỏi mọi danh sách.
- Sau khi xoá, hiện toast "Đã xoá … · Hoàn tác" trong 8 giây. Hết hạn hoặc ở lần mở app sau thì xoá hẳn, bảng `links` xoá theo cascade.
- Nút Xoá đặt ở trang chi tiết, có hộp xác nhận vẽ trong app (không dùng `window.confirm`).

### 5.3 Trạng thái và sắp xếp
- Thêm cột `status` với các giá trị: `following` (Đang theo dõi, mặc định), `plan` (Muốn đọc), `completed` (Đã đọc xong), `dropped` (Bỏ dở). Đổi trạng thái ở trang chi tiết.
- Thanh bên có bộ lọc theo trạng thái. Thư viện sắp xếp được theo Đọc gần đây / Tên A–Z / Ngày thêm / Có chương mới, và nhớ lựa chọn.

### 5.4 Ghi chú và điểm
- Thêm cột `note` (tối đa 2.000 ký tự) và `rating` (1–5, có thể để trống) vào form Sửa thông tin, và hiển thị ở trang chi tiết.

### 5.5 Xuất/nhập thư viện
- Xuất qua `dialog.showSaveDialog` ra JSON dạng `{ app: 'ke-truyen', version, exportedAt, settings, books: [...] }`. Nội dung gồm thông tin truyện, các nguồn, chương, tiến độ, chương đã đọc, trạng thái và ghi chú; có tuỳ chọn kèm bìa dạng base64.
- Nhập qua `dialog.showOpenDialog`:
  - kiểm tra cấu trúc file;
  - gộp theo `linkKey(sourceUrl)` và bảng `links`;
  - nếu trùng thì giữ bản có `readAt` mới hơn và hợp nhất các chương đã đọc;
  - báo kết quả "Thêm X · Cập nhật Y · Bỏ qua Z".
- Test: xuất rồi nhập vào hồ sơ trống phải ra thư viện tương đương.

### 5.6 Nguồn dự phòng
- Thêm bảng `sources(book_id, url, priority, last_ok_at, last_error)`. Nguồn chính vẫn là `books.source_url`.
- Trang chi tiết: thêm, xoá và sắp xếp nguồn dự phòng. Việc thêm nguồn đi qua luồng xem trước giống "Đổi link".
- Khi nguồn chính báo `gone` hoặc `unavailable` lúc đọc, đề xuất "Đọc ở nguồn dự phòng". Dùng `chapterMatch` để tìm chương tương ứng; nếu không khớp chắc chắn thì cho người dùng tự chọn như luồng `choose` hiện có.

## 6. Giai đoạn 3 — Trải nghiệm đọc

### 6.1 Đánh dấu chương đã đọc
- Thêm bảng `read_chapters(book_id, url_key, read_at, PRIMARY KEY(book_id, url_key))`.
- Một chương được tính là đã đọc khi cuộn được từ 90% chiều dài trở lên, hoặc khi người dùng chuyển từ chương đó sang chương sau.
- Danh sách chương: chương đã đọc hiển thị mờ, kèm dấu tích. Có menu "Đánh dấu đã đọc tới đây" và "Bỏ đánh dấu".
- Thẻ truyện và trang chi tiết hiện "Còn N chương chưa đọc". Con số này tính trong `summary()`, không gửi danh sách chương sang UI.

### 6.2 Tự chuyển chương
- Khi chỉ còn chưa đến một màn hình là hết chương, hiện thanh "Chương sau: <tên> →" ở vùng thông báo của trình đọc.
- Tuỳ chọn, mặc định tắt: tự mở chương sau khi đếm ngược 3 giây, có nút Huỷ.

### 6.3 Tải trước chương sau
- Khi chương hiện tại đã tải xong và người dùng đọc được khoảng 30%, tải chương sau trong một trang ẩn (trang này KHÔNG chặn ảnh) để làm nóng cache HTTP.
- Huỷ khi người dùng đổi chương hoặc sau 60 giây. Bật/tắt trong Cài đặt, mặc định bật.

### 6.4 Cài đặt trình đọc
Thêm một bảng điều khiển trên thanh công cụ trình đọc. Cài đặt lưu chung cho mọi truyện, có tuỳ chọn ghi đè riêng từng truyện:
- Thu phóng 50–200% bằng `webContents.setZoomFactor`.
- Giới hạn bề rộng ảnh: chèn CSS `max-width` và căn giữa ảnh trong vùng đọc. Mặc định tắt.
- Chế độ ban đêm: chèn CSS `filter` để giảm sáng và ngả vàng, cho chỉnh mức độ.
- Toàn màn hình: ẩn `#reader-controls` và gọi `window.setFullScreen(true)`. Đưa chuột lên mép trên thì thanh công cụ hiện lại; Esc để thoát.
- Dùng lại cơ chế `insertCSS` hiện có (như `cosmeticRules`). Khi đổi cài đặt thì gỡ CSS cũ bằng key mà `insertCSS` trả về.

### 6.5 Cuộn tự động
- Có nút bật/tắt và thanh chỉnh tốc độ. Chạy trong isolated world bằng `requestAnimationFrame` + `scrollBy`.
- Tự dừng khi người dùng lăn chuột, nhấn phím hoặc kéo thanh cuộn. Nếu bật 6.2 thì cuộn tiếp sang chương sau.

### 6.6 Phím tắt
- Bắt phím qua `before-input-event` của cả cửa sổ chính lẫn `WebContentsView` trình đọc, vì khi đọc focus thường nằm trong trang. Bỏ qua khi focus đang ở ô nhập liệu trên trang.
- Danh sách phím:
  - `←` / `→`: chương trước / chương sau
  - `F11`: toàn màn hình
  - `Esc`: thoát toàn màn hình hoặc đóng bảng đang mở
  - `F5` hoặc `Ctrl+R`: tải lại chương
  - `Ctrl +` / `Ctrl -` / `Ctrl 0`: thu phóng
  - `Ctrl+L`: dán link mới
  - `F1`: bảng phím tắt
- Thêm test E2E cho `←`/`→` và `F11`.

## 7. Giai đoạn 4 — Theo dõi chương mới và thông báo
- Bộ kiểm tra chạy nền:
  - lần đầu chạy 30 giây sau khi mở app, sau đó theo chu kỳ chọn trong Cài đặt (3 giờ / 6 giờ / 12 giờ / Tắt; mặc định 6 giờ);
  - chỉ kiểm tra truyện có trạng thái `following`, chạy tuần tự, tối đa 2 truyện song song;
  - dùng cơ chế trang ẩn có chặn ảnh ở mục 4.5;
  - tạm dừng khi người dùng đang ở trình đọc.
- Thêm cột `last_checked_at`, `new_chapters` (số chương mới kể từ lần người dùng xem gần nhất) và `check_failures`. Nếu lỗi liên tiếp thì giãn dần thời gian kiểm tra (backoff). Chỉ cập nhật `problem` của truyện khi lỗi là `gone`.
- UI:
  - nhãn "N chương mới" trên thẻ truyện;
  - mục "Có cập nhật" ở thanh bên và kiểu sắp xếp "Có chương mới";
  - nút "Kiểm tra ngay" ở thư viện;
  - nhãn tự xoá khi người dùng mở trang chi tiết hoặc đọc truyện.
- Thông báo Windows (`Notification`) gộp chung, ví dụ "3 truyện có chương mới". Bấm vào thông báo thì mở app tới đúng truyện, hoặc mục "Có cập nhật" nếu nhiều truyện. Cho phép tắt thông báo. Lưu ý: ở chế độ dev phải gọi `app.setAppUserModelId` thì thông báo mới hiện.
- Khay hệ thống (tuỳ chọn, mặc định tắt): khi bật, đóng cửa sổ thì app thu xuống khay. Menu khay gồm Mở Kệ Truyện, Kiểm tra chương mới, Thoát.
- Tuỳ chọn "Khởi động cùng Windows" bằng `app.setLoginItemSettings`, mặc định tắt.
- Test:
  - website mẫu thêm chương sau lần lưu đầu thì bộ kiểm tra phải đếm đúng số chương mới;
  - nguồn lỗi không làm mất dữ liệu.

## 8. Giai đoạn 5 — Thêm truyện nhanh

### 8.1 Nhận link từ clipboard
- Khi cửa sổ được focus, main đọc clipboard. Nếu đó là URL http(s) hợp lệ, chưa có trong thư viện và chưa từng bị bỏ qua, hiện toast "Thêm truyện từ link vừa sao chép?" với hai nút Thêm và Bỏ qua.
- Không lưu nội dung clipboard; chỉ nhớ tối đa 20 link đã bỏ qua. Có tuỳ chọn tắt trong Cài đặt.

### 8.2 Giao thức `ke-truyen://`
- Gọi `app.setAsDefaultProtocolClient('ke-truyen')` ở mỗi lần mở app, vì bản portable có thể bị chuyển sang chỗ khác.
- Xử lý `ke-truyen://add?url=<encoded>` trong sự kiện `second-instance` và lúc khởi động. Kiểm tra URL bằng `address()`, rồi luôn mở màn xem trước, không tự lưu.
- Màn Cài đặt hiển thị bookmarklet để người dùng kéo lên thanh dấu trang: `javascript:location.href='ke-truyen://add?url='+encodeURIComponent(location.href)`

### 8.3 Nhập từ bookmark trình duyệt
- Người dùng chọn file bookmark HTML (định dạng Netscape). App liệt kê các link, lọc những link đã có trong thư viện, và cho chọn từng link.
- Thêm hàng loạt bằng trang ẩn, có hiển thị tiến trình. Link lỗi được giữ lại thành danh sách để thử lại.

## 9. Giai đoạn 6 — Thống kê đọc
- Thêm bảng `reading_sessions(book_id, url_key, started_at, seconds)`. Chỉ tính thời gian khi cửa sổ đang focus, trình đọc đang hiện và có thao tác cuộn trong 2 phút gần nhất.
- Màn "Thống kê" gồm:
  - số chương đọc mỗi tuần trong 12 tuần gần nhất (biểu đồ cột SVG tự vẽ);
  - tổng thời gian đọc;
  - chuỗi ngày đọc liên tục;
  - các truyện đọc nhiều nhất.
- Hỗ trợ cả giao diện sáng và tối.

## 10. Giai đoạn 7 — Quy tắc riêng cho từng website
- Tạo thư mục `src/sites/`, mỗi file là quy tắc cho một website. Quy tắc phải ở dạng DỮ LIỆU THUẦN, vì `inspectPage` và `collectPageChapters` được serialize vào trang nên không truyền hàm vào được. Mỗi quy tắc gồm:
  - `hosts`;
  - selector vùng chương bổ sung;
  - mẫu URL chương (regex dạng chuỗi);
  - CSS ẩn quảng cáo;
  - cờ "cần giữ request quảng cáo".
- Chuyển phần xử lý riêng TruyenQQ trong `reader-format.js` sang `src/sites/truyenqq.js`. Logic cắt banner chạy ở main thì vẫn giữ dạng hàm.
- Nếu không khớp host nào, dùng quy tắc chung làm mặc định.
- Viết hướng dẫn ngắn trong README về cách thêm quy tắc cho website mới.

## 11. Việc người dùng tự làm (ngoài code)
- Chuyển thư mục dự án ra ngoài OneDrive, ví dụ `C:\dev\ke-truyen`. Hiện `node_modules`, `.tool-cache` và `release` cộng lại khoảng 3,3 GB và đang bị OneDrive đồng bộ.

## 12. Báo cáo sau mỗi giai đoạn
Hết mỗi giai đoạn, báo cáo gồm:
- danh sách thay đổi theo từng file;
- các migration mới (số phiên bản và nội dung);
- các IPC mới;
- test mới và kết quả `npm test`;
- số liệu trước/sau nếu có (kích thước zip, thời gian quét chương, số lần ghi DB);
- rủi ro hoặc việc còn dang dở.

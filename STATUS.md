# Tiến độ nâng cấp Kệ Truyện

Yêu cầu và thứ tự thực hiện nằm trong [PROMPT-nang-cap.md](PROMPT-nang-cap.md).

## Giai đoạn 0 · Đóng gói Windows

- `scripts/package-win.js` dọn các thư mục build cũ, tạo bản chạy thử tại một đường dẫn cố định, giữ hai gói ngôn ngữ, đóng mã nguồn vào ASAR và đặt bốn fuse Electron.
- `src/main.js` dùng icon trong tệp thực thi cho ghim taskbar. `package.json` và lockfile thêm hai gói đóng gói chính thức của Electron. README cập nhật đường dẫn bản chạy thử.
- Migration và IPC mới đều bằng 0. `npm.cmd test` qua 13/13 ca. Đã kiểm tra các fuse, nội dung ZIP và chạy luồng truyện mẫu từ ZIP giải nén với hồ sơ tạm trên Windows hiện tại.
- ZIP từ 158.923.811 xuống 146.606.581 byte. Tám thư mục build cũ chiếm 2.625.793.048 byte đã được thay bằng một thư mục chạy thử. Chưa thử trên máy Windows thứ hai.
- Mốc so sánh giai đoạn 1. Kịch bản mẫu tải thêm, cuộn và phân trang mất 16,7 giây ở lượt kiểm thử này.

## Giai đoạn 1 · Hiệu năng và dữ liệu

- `src/migrations.js` dùng `PRAGMA user_version`, transaction và snapshot SQLite trước khi cập nhật. Phiên bản 1 chuẩn hóa schema cũ và bỏ chương lẫn từ truyện khác. Phiên bản 2 thêm `cover_updated_at`.
- `src/library.js` trả bản tóm tắt trong một truy vấn, tính vị trí chương và ghi tiến độ từ bản ghi nhỏ. `src/browser.js` xử lý ảnh WebP và giữ tương thích PNG/JPEG. `src/main.js` tái sử dụng trang ẩn, giảm tải tài nguyên và giảm số lần ghi vị trí. `src/logger.js` ghi nhật ký xoay vòng.
- `src/preload.js` thêm IPC `get` và `chapterOrder`. `src/ui/ui.js` và CSS thêm tìm chương, xem thêm, đổi thứ tự và tới chương đang đọc. README mô tả cách dùng và vị trí sao lưu.
- `test/desktop.test.js` kiểm tra bản sao DB, migration chạy một lần, 2.000 chương, chuyển hướng URL và số lần ghi trong lúc cuộn. `npm.cmd test` qua 14/14 ca.
- Cuộn liên tục 5 giây ghi 0 lần và ghi 1 lần sau khi dừng. Hai lượt đo phân trang cũ là 5.968 và 5.958 ms. Hai lượt mới là 5.955 và 5.970 ms. Trang mẫu mất khoảng 5,96 giây ở cả hai bản.

## Giai đoạn 2 · Quản lý thư viện

- Migration 3 trong `src/migrations.js` thêm trường xoá mềm, trạng thái, ghi chú, điểm và bảng nguồn dự phòng. `src/library.js` quản lý thời hạn hoàn tác, thứ tự nguồn và bộ lọc dữ liệu.
- `src/library-transfer.js` xuất và nhập JSON, kiểm tra đầu vào, gộp link và giữ bản có tiến độ mới hơn. `src/main.js` nối hộp thoại tệp và luồng đọc từ nguồn dự phòng với trang xem trước.
- IPC mới là `librarySort`, `shelfFilter`, `status`, `remove`, `undoRemove`, `openLogs`, `exportLibrary`, `importLibrary`, `backupSource`, `removeSource` và `moveSource`. `src/ui` có Cài đặt, trạng thái, nguồn dự phòng và hoàn tác. README đã cập nhật.
- `test/desktop.test.js` kiểm tra sao lưu từ schema cũ, xuất và nhập có bìa, nguồn dự phòng khớp và lệch cách đánh số, lọc trạng thái và hoàn tác. `npm.cmd test` qua 16/16 ca. Hộp thoại chọn tệp Windows dùng API Electron, còn phép kiểm nhập và xuất dùng hồ sơ tạm.

## Giai đoạn 3 · Trải nghiệm đọc

- Migration 4 thêm bảng `read_chapters`, số chương chưa đọc và thiết lập trình đọc riêng từng truyện. `src/library.js` cập nhật dấu đã đọc, `src/library-transfer.js` giữ dữ liệu này khi nhập và xuất JSON.
- `src/reader-controls.js`, `src/inspect-page.js` và `src/main.js` xử lý thu phóng, CSS ảnh và ánh sáng, tự cuộn, gợi ý chương sau, toàn màn hình và tải trước. `src/ui` thêm bảng tuỳ chỉnh, phím tắt và thao tác đánh dấu đã đọc.
- IPC mới là `unreads`, `readerPreferences`, `autoScroll` và `fullReader`. README có mục Trong trình đọc.
- `npm.cmd test` qua 17/17 ca. Ca mới thử phím mũi tên trong hai vùng nội dung, F11 và Esc, cấu hình ban đêm theo truyện, dừng cuộn khi có thao tác và đánh dấu đã đọc. Tải trước được giữ trong phiên trình đọc và phụ thuộc chính sách cache của nguồn.

## Giai đoạn 4 · Theo dõi chương mới

- Migration 5 thêm thời điểm kiểm tra, số chương mới và số lần lỗi. `src/chapter-monitor.js` lên lịch, giãn chu kỳ khi lỗi và tạm dừng khi người dùng đang đọc. `src/library.js` cập nhật chương mới và giữ tiến độ.
- `src/main.js` có thông báo Windows, khay hệ thống và tuỳ chọn khởi động cùng Windows. `src/ui` có Cài đặt theo dõi, mục Có cập nhật và nút Kiểm tra ngay. README đã cập nhật.
- IPC mới là `updatePreferences` và `checkUpdates`. `npm.cmd test` qua 19/19 ca, gồm đếm chương một lần, xoá nhãn khi xem chi tiết, kiểm tra và lùi lịch sau lỗi. Các bài kiểm thử chạy với nguồn mẫu. Thông báo Windows, khay và khởi động cùng Windows cần kiểm tra với phiên Windows tương tác.

## Giai đoạn 5 · Thêm truyện nhanh

- `src/quick-add.js` kiểm tra deep link và đọc bookmark Netscape dưới dạng dữ liệu. `src/main.js` gợi ý link clipboard, xử lý `ke-truyen://`, nhập nhiều link và lưu danh sách thử lại. Các link clipboard đã bỏ qua chỉ được nhớ dưới dạng băm trong bộ nhớ.
- IPC mới là `clipboardPreference`, `skipClipboard`, `pickBookmarks`, `bookmarkRetries` và `importBookmarks`. `src/ui` có gợi ý, bookmarklet và danh sách chọn link. README đã cập nhật. Giai đoạn này không có migration.
- `npm.cmd test` qua 21/21 ca. Các ca mới kiểm tra deep link, clipboard giả lập, lọc trùng và danh sách nhập lỗi. Hồ sơ thử riêng giữ nguyên liên kết giao thức đang đăng ký trong Windows.

## Giai đoạn 6 · Thống kê đọc

- Migration 6 thêm bảng `reading_sessions`. `src/reading-stats.js` ghi thời gian có tiêu điểm và cuộn gần đây, tính tổng thời gian, chuỗi ngày, xếp hạng truyện và số chương theo tuần.
- `src/main.js` theo dõi phiên đọc và nối IPC `statistics` trong `src/preload.js`. `src/ui` có trang Thống kê với biểu đồ SVG 12 tuần. README cập nhật điều kiện tính thời gian.
- `npm.cmd test` qua 23/23 ca. Đã kiểm tra mốc mất tiêu điểm, hết thời gian cuộn gần đây và biểu đồ sáng/tối. Ảnh kiểm thử nằm tại `test-results/thong-ke-toi.png`.

## Giai đoạn 7 · Quy tắc riêng cho website

- `src/sites/index.js` chọn theo tên miền chính xác và dùng mặc định chung cho các nguồn khác. `src/sites/truyenqq.js` chứa dữ liệu, selector và mẫu URL cho TruyenQQ.
- `src/browser.js` truyền quy tắc vào `src/inspect-page.js` và `src/chapter-catalog.js` trong vùng cách ly. `src/reader-format.js` đọc cấu hình và giữ phép xác minh banner trước khi cắt.
- README có hướng dẫn thêm quy tắc. Giai đoạn này không có migration hay IPC mới. `npm.cmd test` qua 25/25 ca. Bài kiểm thử dùng nguồn mẫu và kiểm tra tên miền tương tự vẫn rơi về quy tắc chung.

## Bàn giao

- Bản Windows x64 nằm tại `release/Ke-Truyen-win-x64`, cùng tệp `release/Ke-Truyen-1.0.0-win-x64.zip` dung lượng 146.636.261 byte. SHA-256 của ZIP là `3c869fc7a12b775c2e46b6e50cec51ce6ee44208bdb31f461a9dcc6416a83a81`.
- Đã giải nén ZIP trên Windows với hồ sơ tạm và thử mở truyện mẫu, đọc chương đầu, lưu bìa và mở biểu đồ Thống kê. Đã đối chiếu tên và tài nguyên của tệp thực thi, ASAR, hai gói ngôn ngữ, bốn fuse và README đóng gói.
- Bộ kiểm thử cuối qua 25/25 ca trên nguồn mẫu. Việc thử trên máy Windows khác và thử trực tiếp thông báo, khay hệ thống, khởi động cùng Windows còn để xác minh.

## Đợt sửa lỗi

Bản **1.1.0** hoàn thành bảy việc trong [PROMPT-sua-loi.md](PROMPT-sua-loi.md).

| Tệp | Thay đổi |
| --- | --- |
| `src/model.js` | Xác định các chương cùng loại có số nhỏ hơn chương đang đọc, kể cả danh sách xếp mới nhất trước. |
| `src/migrations.js`, `src/library.js` | Migration 7 thêm `read_chapters.origin` nhận `reading` hoặc `manual`. Migration giữ bản sao SQLite, thêm dấu thủ công cho các chương trước tiến độ khi nhận diện được và tính lại số chưa đọc. Khi đọc một chương đã đánh dấu thủ công, ứng dụng chuyển dấu thành `reading` và cập nhật thời điểm. JSON thư viện phiên bản 1 lưu thêm nguồn dấu đọc. Các bản ghi có sẵn và JSON cũ thiếu nguồn dấu được coi là `reading`. |
| `src/reading-stats.js` | Biểu đồ tuần chỉ đếm dấu `reading`. |
| `src/logger.js` | Ghi tên và lý do lỗi, giới hạn thông báo 200 ký tự, lược query và hash khỏi URL và giữ cơ chế xoay vòng ba tệp. Nội dung stack được bỏ qua. |
| `src/inspect-page.js`, `src/main.js`, `src/preload.js` | Chờ chiều dài trang ổn định và ảnh gần khung nhìn tải xong trước khi đánh dấu đã đọc hoặc đề xuất chương sau. IPC `confirmAutoNext` kiểm tra lại ngay trước khi tự chuyển. |
| `src/ui/ui.js`, `src/ui/style.css` | Thêm ô đánh dấu các chương trước trong bản xem trước và đặt gợi ý chương sau cùng hàng trạng thái để tránh làm thay đổi chiều cao vùng đọc. |
| `src/reader-controls.js` | Dùng lớp phủ CSS ấm chỉ nằm trong khung nhìn. Lớp phủ cho click và cuộn xuyên qua, sau đó được gỡ khi tắt chế độ ban đêm. |
| `package.json`, `package-lock.json`, `scripts/package-win.js`, `README.md` | Nâng phiên bản, tạo bản mới trước khi dọn ZIP cũ và có đường dẫn chạy thử theo phiên bản nếu Windows khoá thư mục cũ. README cập nhật luồng sử dụng. |
| `test/desktop.test.js`, `test/fixtures.js` | Thêm kiểm thử DB cũ, ô đánh dấu trong bản xem trước, nguồn dấu đọc, nhật ký, tải ảnh dần, lớp phủ ban đêm và cả hai mã lỗi thiếu IPv6. |

`npm.cmd test` qua lần lượt 27/27, 28/28, 30/30, 31/31, 31/31, 32/32 và 32/32 ca ở việc 1 đến 7. Ca DB cũ ở Chương 150/200 còn 51 chương, trong đó Chương 150 vẫn chưa được đánh dấu. Ca tải ảnh dần xác nhận app giữ chương hiện tại khi ảnh cuối đang tải và chỉ mở chương kế tiếp sau khi ổn định.

Bản ZIP `release/Ke-Truyen-1.1.0-win-x64.zip` có dung lượng **146.637.780 byte**. SHA-256 là `307e40569abaa26388c85e19fe9defe432ab0d664a70c49fd303a6aa19991ba7`. ZIP 1.0.0 đã được dọn. Bản chạy 1.1.0 ở `release/Ke-Truyen-1.1.0-win-x64` vì Claude đang giữ tệp `app.asar` trong thư mục chạy thử cũ.

Đã giải nén ZIP trên Windows với hồ sơ tạm, đối chiếu phiên bản trong ASAR và README, rồi mở thư viện, lưu truyện mẫu và đọc Chương 1.

## Kiểm tra thủ công trên Windows

- [ ] Nhận thông báo chương mới và bấm vào để kiểm tra mở đúng truyện.
- [ ] Bật khay hệ thống, đóng cửa sổ và kiểm tra menu **Thoát**.
- [ ] Bật **Khởi động cùng Windows** rồi kiểm tra ở lần đăng nhập tiếp theo.
- [ ] Bấm bookmarklet `ke-truyen://` từ Chrome hoặc Edge thật rồi kiểm tra bản xem trước.
- [ ] Giải nén và chạy ZIP trên một máy Windows khác.
- [ ] Thử chế độ ban đêm và tự chuyển chương trên nguồn truyện thật sử dụng tải ảnh dần.

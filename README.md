# Kệ Truyện

Kệ Truyện là ứng dụng desktop tiếng Việt để lưu link truyện tranh, mở chương đã đọc và tìm lại truyện khi một nguồn ngừng hoạt động.

## Mở trên Windows

**Bản chạy thử Windows x64.** Giải nén toàn bộ `Ke-Truyen-1.0.0-win-x64.zip` vào một thư mục, rồi chạy `Ke Truyen.exe`. Bản này có sẵn Chromium và SQLite. Giữ các tệp và thư mục đi cùng tệp `.exe`. Bản chạy thử chưa có chữ ký số của nhà phát hành.

**Chạy từ mã nguồn.** Cài Node.js 24 trở lên trên Windows x64, mở PowerShell tại thư mục dự án rồi chạy hai lệnh sau. Lần cài đầu cần mạng để tải Electron.

~~~powershell
npm.cmd ci
npm.cmd start
~~~

Nếu tệp chạy Electron chưa được tải sau bước cài, chạy `node node_modules\electron\install.js` rồi mở lại ứng dụng.

## Sử dụng

- **Thêm truyện.** Dán địa chỉ truyện hoặc chương trên màn hình thư viện rồi nhấn Enter. Sửa các trường trong bản xem trước và bấm **Lưu truyện**. Bạn có thể nhập tên và thêm danh sách chương bằng tay. Với thư viện trống, **Mở truyện mẫu** sẽ mở bộ Đèn qua phố.
- **Đọc tiếp.** Bấm **Đọc tiếp** từ thẻ truyện hoặc trang chi tiết. Dùng danh sách chương trên thanh đọc để chuyển chương, hoặc dùng **Chỉnh tiến độ** để ghi chương thủ công. Khi nhận diện được vị trí cuộn của trang, ứng dụng lưu và khôi phục vị trí đó.
- **Đổi link nguồn.** Mở truyện rồi bấm **Đổi link**. Nếu nguồn đã trả 404 hoặc 410, bạn có thể dùng **Dán link mới** ngay trên thẻ truyện. Kiểm tra tên trên nguồn mới rồi xác nhận. Khi cần đối chiếu cách đánh số, **Đọc tiếp** sẽ hiện chương đã lưu cùng danh sách chọn và ô dán link chương tương ứng.
- **Tìm và đọc khi không có mạng.** Dùng ô tìm theo tên, mục **Đang đọc** theo thứ tự mở gần đây, hoặc nút giao diện sáng và tối trong thanh bên. SQLite lưu thư viện, bìa đã tải được, nguồn và tiến độ tại `%APPDATA%\Kệ Truyện\thu-vien.sqlite`. Hãy đóng ứng dụng trước khi sao lưu thư mục dữ liệu. Nội dung chương trực tuyến cần kết nối tới nguồn.

Mức nhận diện phụ thuộc vào dữ liệu có cấu trúc, danh sách chương và cách hiển thị của từng website. Vị trí cuộn được khôi phục theo URL chương để tránh áp dụng tọa độ của một bố cục sang bố cục khác. Trang dùng vùng cuộn riêng, bố cục động hoặc cơ chế giới hạn truy cập có thể cần cập nhật chương thủ công.

## Kiểm thử và đóng gói

~~~powershell
npm.cmd test
npm.cmd run package:win
~~~

Kiểm thử mở Electron thật và khởi động các trang mẫu trên localhost. Mỗi lượt dùng một thư mục dữ liệu tạm. Ảnh chụp giao diện được lưu vào `test-results`. Lệnh đóng gói tạo bản ZIP trong `release` và in đường dẫn thư mục chạy thử.

| Tình huống | Điều được kiểm tra |
|---|---|
| 1. Link đủ dữ liệu | Tên, bìa, tác giả, mô tả và ba chương được điền. Link truyện và link chương đã lưu mở cùng một mục. |
| 2. Link thiếu dữ liệu | Các trường được để trống. Có thể nhập tên, lưu truyện và ghi chương thủ công. |
| 3. Đọc tiếp sau khi mở lại | Mở lại đúng chương 2, khôi phục trang 2 tại vị trí cuộn 1.220 px. |
| 4. Nguồn cũ trả 404 | Thẻ truyện giữ tên và chương đọc dở, đồng thời hiện trạng thái và nút dán link mới. |
| 5. Đổi nguồn | Xem trước và đổi sang tên miền khác. Chương 2 được khớp ở nguồn cùng cách đánh số. Nguồn đánh số lại yêu cầu chọn chương 102. Link mới trả 404 giữ nguyên nguồn đang dùng. |
| 6. Mất mạng | Giả lập mất kết nối của Chromium. Thư viện vẫn mở, còn ảnh bìa và tiến độ. Trình đọc tải lại được sau khi khôi phục mạng. |

Các ca bổ sung kiểm tra dán link chương trước link bộ truyện, tìm kiếm không dấu, chỉnh thông tin, trang yêu cầu đăng nhập, quá thời gian chờ và truyện mẫu đi kèm.

## Mã nguồn và hình ảnh

- `src/main.js` điều phối thư viện và cửa sổ đọc. `src/browser.js` và `src/inspect-page.js` mở và nhận diện nội dung trang. `src/library.js` lưu dữ liệu bằng SQLite.
- `src/ui` chứa giao diện. `test` chứa kịch bản desktop và máy chủ mẫu. `scripts/package-win.js` đóng gói Windows x64.
- Bản minh họa `src/ui/assets/pho-den.webp` được tạo bằng ImageGen tích hợp. Bìa `src/ui/assets/bia-mau.webp` được cắt từ ảnh này. Mô tả tạo ảnh yêu cầu minh họa manga in lưới nguyên bản với lữ khách áo xanh ngắm phố cảng dưới mưa và đèn lồng san hô, tông chàm, chủ thể bên phải và khoảng tối bên trái để đặt nội dung giao diện.

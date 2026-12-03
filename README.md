# Kệ Truyện

<img src="src/ui/assets/icon.svg" alt="Logo ba quyển sách của Kệ Truyện" width="80" />

Kệ Truyện là ứng dụng Windows tiếng Việt để lưu link truyện tranh, đọc ngay trong ứng dụng và mở lại chương đang đọc dở. Thư viện và tiến độ được lưu trên máy bằng SQLite.

## Chạy trên Windows

Cần **Windows x64**, **Node.js 24 trở lên** và **Git** nếu tải mã nguồn bằng lệnh bên dưới. Lần cài đầu cần kết nối mạng để tải các gói và Electron.

```powershell
git clone https://github.com/Duc1011/ke-truyen.git
cd ke-truyen
npm.cmd ci
npm.cmd start
```

Nếu thư viện đang trống, chọn **Mở truyện mẫu** để thử trình đọc ngay. Truyện mẫu đi kèm ứng dụng và có thể mở khi mất mạng.

## Sử dụng

| Việc cần làm | Cách thực hiện |
| --- | --- |
| Thêm truyện từ link | Nhập URL vào ô **Dán link truyện hoặc chương** rồi nhấn Enter. Xem lại tên, bìa, tác giả, mô tả và danh sách chương trước khi lưu. Bạn có thể tự điền các trường còn trống. Link đã có sẽ mở mục tương ứng trong thư viện. |
| Đọc tiếp | Chọn **Đọc tiếp** để mở chương gần nhất. Ứng dụng khôi phục vị trí cuộn khi nhận diện được trên cùng URL chương. Có thể ghi chương thủ công bằng **Chỉnh tiến độ**. |
| Lấy thêm chương | Chọn **Làm mới danh sách** trong trang chi tiết. Ứng dụng thử lấy các chương của cùng bộ từ danh sách công khai, kể cả nguồn dùng nút tải thêm, tải khi cuộn, phân trang hoặc có danh sách trong trình đọc. |
| Đổi link nguồn | Chọn **Đổi link** và xác nhận sau khi xem trước. Nếu nguồn mới đánh số khác, giữ chương đã đọc dở để bạn chọn chương tương ứng. |
| Mở thư viện khi mất mạng | Bìa đã tải, thông tin truyện và tiến độ vẫn xem được. Chương trên website cần có kết nối đến nguồn. |

Dùng ô tìm kiếm để lọc theo tên, mở mục **Đang đọc** để xem theo lần mở gần nhất và đổi giao diện sáng hoặc tối ở thanh bên. Trình đọc lọc một số quảng cáo nhận diện được.

### Khi nguồn có lỗi

- Nếu nguồn trả về **404** hoặc **410**, thẻ truyện hiện **Link cũ không còn hoạt động** và nút **Dán link mới**. Nếu link mới lỗi, ứng dụng giữ nguồn và tiến độ đang lưu.
- Khi mất mạng, hết thời gian chờ hoặc nguồn yêu cầu đăng nhập, ứng dụng báo tình trạng tương ứng. Có thể thử lại sau khi xử lý trên nguồn.
- Cách lấy chương và bìa phụ thuộc vào cấu trúc từng website. Khi phát hiện còn thiếu chương, ứng dụng hiển thị số đã lấy và cho làm mới. Chương giới hạn truy cập vẫn cần quyền do website cấp.

## Dữ liệu trên máy

Cơ sở dữ liệu được lưu tại `%APPDATA%\Kệ Truyện\thu-vien.sqlite`. Tệp này lưu thông tin truyện, URL nguồn, ảnh bìa đã lưu và tiến độ đọc. Đóng ứng dụng trước khi sao lưu thư mục `%APPDATA%\Kệ Truyện`.

## Kiểm thử

```powershell
npm.cmd test
```

Bộ kiểm thử khởi động Electron thật bằng Playwright, dùng các website mẫu chạy trên localhost và hồ sơ dữ liệu tạm. Ảnh chụp từ một số kịch bản nằm trong `test-results/`.

| Kịch bản | Điều được kiểm tra |
| --- | --- |
| Trang có đủ dữ liệu hoặc thiếu metadata | Điền tên, bìa, tác giả, mô tả và chương từ trang mẫu. Nhập tên thủ công khi cần và nhận diện link trùng. |
| Đọc tiếp sau khi đóng app | Mở lại đúng chương và khôi phục vị trí cuộn. |
| Link lỗi và đổi nguồn | Giữ tiến độ khi nguồn trả 404. Khớp chương khi đổi tên miền và yêu cầu chọn khi lệch số. Giữ nguồn cũ nếu link mới lỗi. |
| Mất mạng | Thư viện, bìa và tiến độ vẫn hiển thị. Tải lại chương sau khi có mạng. |
| Danh sách chương | Loại chương của truyện gợi ý, sửa dữ liệu cũ và lấy đủ chương từ các trang mẫu dùng nhiều đợt tải hoặc phân trang. Báo thiếu nếu một trang kế tiếp gặp lỗi. |
| Trình đọc | Chuyển chương và kiểm tra vùng quảng cáo mẫu được ẩn trong khi nội dung vẫn hiển thị. |

## Đóng gói bản portable

Sau khi cài các gói bằng `npm.cmd ci`, chạy lệnh sau trên Windows x64.

```powershell
npm.cmd run package:win
```

Lệnh tạo `release/Ke-Truyen-1.0.0-win-x64.zip`. Giải nén **toàn bộ** ZIP rồi chạy `Ke Truyen.exe` trong thư mục `Ke-Truyen-win-x64`. Bản portable đã kèm Chromium và SQLite và hiện chưa có chữ ký số. Để ghim, mở ứng dụng rồi nhấp chuột phải vào logo trên thanh tác vụ và chọn **Pin to taskbar**.

## Cấu trúc mã nguồn

| Đường dẫn | Vai trò |
| --- | --- |
| [`src/main.js`](src/main.js) | Điều phối cửa sổ, luồng thêm truyện và trình đọc Electron. |
| [`src/browser.js`](src/browser.js), [`src/inspect-page.js`](src/inspect-page.js), [`src/chapter-catalog.js`](src/chapter-catalog.js) | Tải trang và nhận diện dữ liệu truyện, ảnh bìa, danh sách chương. |
| [`src/library.js`](src/library.js) | Lưu thư viện và tiến độ bằng SQLite. |
| [`src/ui/`](src/ui/) | Giao diện tiếng Việt và tài nguyên. |
| [`test/`](test/) | Bộ kiểm thử và máy chủ mẫu. |
| [`scripts/package-win.js`](scripts/package-win.js) | Tạo bản portable Windows, nhúng logo và tên ứng dụng vào tệp thực thi. |

Ảnh minh họa và bìa của truyện mẫu được tạo bằng ImageGen.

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
| Thêm truyện từ link | Nhập URL vào ô **Dán link truyện hoặc chương** rồi nhấn Enter. Kiểm tra thông tin trước khi lưu. Khi thêm từ link một chương, có thể chọn đánh dấu các chương trước là đã đọc. Link đã có sẽ mở mục tương ứng trong thư viện. |
| Đọc tiếp | Chọn **Đọc tiếp** để mở chương gần nhất. Ứng dụng khôi phục vị trí cuộn khi nhận diện được trên cùng URL chương. Có thể ghi chương thủ công bằng **Chỉnh tiến độ**. |
| Lấy thêm chương | Chọn **Làm mới danh sách** trong trang chi tiết. Ứng dụng thử lấy các chương của cùng bộ từ danh sách công khai, kể cả nguồn dùng nút tải thêm, tải khi cuộn, phân trang hoặc có danh sách trong trình đọc. |
| Tìm trong danh sách dài | Gõ tên hoặc số ở ô **Tìm chương**. Dùng **Mới nhất trước** để đổi thứ tự, **Tới chương đang đọc** để nhảy đến chương đã lưu hoặc **Xem thêm** để mở 100 chương tiếp theo. |
| Đổi link nguồn | Chọn **Đổi link** và xác nhận sau khi xem trước. Nếu nguồn mới đánh số khác, giữ chương đã đọc dở để bạn chọn chương tương ứng. |
| Mở thư viện khi mất mạng | Bìa đã tải, thông tin truyện và tiến độ vẫn xem được. Chương trên website cần có kết nối đến nguồn. |

Dùng ô tìm kiếm để lọc theo tên, mở mục **Đang đọc** để xem theo lần mở gần nhất và đổi giao diện sáng hoặc tối ở thanh bên. Trình đọc lọc một số quảng cáo nhận diện được.

### Quản lý thư viện

- Đổi trạng thái ở trang chi tiết rồi lọc theo trạng thái ở thanh bên. Trang thư viện có thể sắp xếp theo tên, ngày thêm hoặc lần đọc gần đây.
- Dùng **Sửa thông tin** để thêm ghi chú và chấm điểm. Chọn **Xoá truyện** ở trang chi tiết rồi xác nhận. Bạn có 8 giây để hoàn tác.
- Thêm và sắp xếp **Nguồn dự phòng** ở trang chi tiết. Khi nguồn chính gặp lỗi, **Đọc ở nguồn dự phòng** sẽ mở chương khớp hoặc yêu cầu chọn chương.
- Trong **Cài đặt**, dùng **Xuất thư viện** để tạo bản JSON có thể kèm ảnh bìa. **Nhập thư viện** gộp link trùng và ưu tiên bản có lần đọc gần hơn.

### Theo dõi chương mới

Ứng dụng kiểm tra các truyện **Đang theo dõi** khi chạy. Chu kỳ mặc định là 6 giờ và có thể đổi trong **Cài đặt**. Bạn có thể dùng **Kiểm tra ngay** ở thư viện. Mục **Có cập nhật** tập hợp truyện có chương mới và nhãn được xoá khi bạn mở chi tiết hoặc đọc truyện.

Trong **Cài đặt**, bạn có thể tắt thông báo Windows, bật thu xuống khay hệ thống hoặc bật khởi động cùng Windows.

### Thêm truyện nhanh

- Sao chép một link rồi quay lại Kệ Truyện. Gợi ý **Thêm truyện từ link vừa sao chép?** mở bản xem trước. Bạn có thể tắt gợi ý trong **Cài đặt**.
- Kéo **Thêm vào Kệ Truyện** từ Cài đặt lên thanh dấu trang của trình duyệt. Khi đang ở trang truyện, bấm dấu trang để mở bản xem trước trong ứng dụng.
- Dùng **Nhập bookmark HTML** trong Cài đặt để chọn các link đã xuất từ trình duyệt. Các link nhập lỗi nằm trong danh sách riêng để thử lại.

### Khi nguồn có lỗi

- Nếu nguồn trả về **404** hoặc **410**, thẻ truyện hiện **Link cũ không còn hoạt động** và nút **Dán link mới**. Nếu link mới lỗi, ứng dụng giữ nguồn và tiến độ đang lưu.
- Khi mất mạng, hết thời gian chờ hoặc nguồn yêu cầu đăng nhập, ứng dụng báo tình trạng tương ứng. Có thể thử lại sau khi xử lý trên nguồn.
- Cách lấy chương và bìa phụ thuộc vào cấu trúc từng website. Khi phát hiện còn thiếu chương, ứng dụng hiển thị số đã lấy và cho làm mới. Chương giới hạn truy cập vẫn cần quyền do website cấp.

### Trong trình đọc

- Khi cuộn gần hết chương hoặc chuyển sang chương kế tiếp, app đánh dấu chương đã đọc. Nhấp chuột phải vào chương ở trang chi tiết để đánh dấu tới chương đó hoặc bỏ dấu.
- Mở **Tuỳ chỉnh** để đổi độ thu phóng, bề rộng ảnh, chế độ ban đêm và tốc độ cuộn. Có thể dùng thiết lập chung hoặc chỉ áp dụng cho truyện đang đọc.
- Khi gần hết chương và trang đã ổn định, app gợi ý chương sau. Có thể bật tự chuyển sau 3 giây hoặc tắt tải trước chương kế tiếp.
- Dùng **← / →** để chuyển chương, **F11** để toàn màn hình và **Esc** để thoát. **F1** mở bảng phím tắt.

### Thống kê đọc

Thanh bên có mục **Thống kê** với biểu đồ chương đã đọc trong 12 tuần, tổng thời gian đọc, chuỗi ngày và các truyện đọc nhiều nhất. Biểu đồ đếm các chương đã đọc trong trình đọc. Dấu đọc thủ công cập nhật số chương còn lại trong thư viện. Thời gian được tính khi trình đọc đang mở, cửa sổ có tiêu điểm và có thao tác cuộn trong 2 phút gần nhất.

## Dữ liệu trên máy

Cơ sở dữ liệu được lưu tại `%APPDATA%\Kệ Truyện\thu-vien.sqlite`. Tệp này lưu thông tin truyện, URL nguồn, ảnh bìa đã lưu và tiến độ đọc. Đóng ứng dụng trước khi sao lưu thư mục `%APPDATA%\Kệ Truyện`.

Khi nâng cấp cấu trúc cơ sở dữ liệu, ứng dụng tạo bản sao `thu-vien.backup-v*.sqlite` trong cùng thư mục và giữ tối đa ba phiên bản. Nhật ký nằm tại `%APPDATA%\Kệ Truyện\logs\ke-truyen.log`. URL trong nhật ký chỉ gồm tên miền và đường dẫn.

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
| Quản lý thư viện | Xuất và nhập JSON, gộp tiến độ, đổi trạng thái, hoàn tác xoá và thử nguồn dự phòng có cách đánh số khác. |
| Trình đọc | Chuyển chương và kiểm tra vùng quảng cáo mẫu được ẩn trong khi nội dung vẫn hiển thị. |

## Đóng gói bản portable

Sau khi cài các gói bằng `npm.cmd ci`, chạy lệnh sau trên Windows x64.

```powershell
npm.cmd run package:win
```

Lệnh tạo `release/Ke-Truyen-1.1.0-win-x64.zip` và dọn các ZIP phiên bản trước. Bản chạy thử nằm tại `release/Ke-Truyen-win-x64` hoặc thư mục theo phiên bản mà lệnh in ra nếu Windows đang giữ thư mục cũ. Giải nén **toàn bộ** ZIP rồi chạy `Ke Truyen.exe`. Bản portable kèm Chromium và SQLite, có tài nguyên tiếng Việt và tiếng Anh, và hiện chưa có chữ ký số. Để ghim, mở ứng dụng rồi nhấp chuột phải vào logo trên thanh tác vụ và chọn **Pin to taskbar**.

## Cấu trúc mã nguồn

| Đường dẫn | Vai trò |
| --- | --- |
| [`src/main.js`](src/main.js) | Điều phối cửa sổ, luồng thêm truyện và trình đọc Electron. |
| [`src/browser.js`](src/browser.js), [`src/inspect-page.js`](src/inspect-page.js), [`src/chapter-catalog.js`](src/chapter-catalog.js) | Tải trang và nhận diện dữ liệu truyện, ảnh bìa, danh sách chương. |
| [`src/library.js`](src/library.js) | Lưu thư viện và tiến độ bằng SQLite. |
| [`src/sites/`](src/sites/) | Các quy tắc nhận diện và hiển thị riêng theo tên miền. |
| [`src/ui/`](src/ui/) | Giao diện tiếng Việt và tài nguyên. |
| [`test/`](test/) | Bộ kiểm thử và máy chủ mẫu. |
| [`scripts/package-win.js`](scripts/package-win.js) | Tạo bản portable Windows, nhúng logo và tên ứng dụng vào tệp thực thi. |

Ảnh minh họa và bìa của truyện mẫu được tạo bằng ImageGen.

### Thêm quy tắc cho một website

Tạo một tệp dữ liệu trong [`src/sites/`](src/sites/) theo mẫu [TruyenQQ](src/sites/truyenqq.js) rồi thêm vào danh sách `knownSites` trong [`src/sites/index.js`](src/sites/index.js). Điền tên miền khớp chính xác trong `hosts`, selector danh sách trong `chapterAreas` và mẫu đường dẫn trong `chapterUrlPattern`. Nhóm bắt đầu tiên của mẫu có thể chứa số chương để ứng dụng nhận diện từ URL.

Dùng `adSelectors` cho các vùng quảng cáo cụ thể và bật `keepAdRequests` nếu trang cần các yêu cầu đó để tải nội dung. Quy tắc dùng dữ liệu thuần để truyền được vào vùng cách ly của trang. Website chưa có quy tắc sẽ dùng bộ nhận diện chung. Thêm website mẫu trong `test/fixtures.js` và chạy `npm.cmd test` để kiểm tra.

# Lịch rảnh tháng 12

Web nhỏ để mọi người cùng chọn ngày rảnh trong tháng 12 năm 2026. Không cần đăng nhập, mỗi người chỉ cần nhập tên rồi chạm vào ngày.

## Chạy thử trên máy bạn

Cần cài Node 18 trở lên. Mở terminal trong thư mục này:

    node server.js

Mở http://localhost:3000. Dữ liệu được lưu trong file `data/data.json`.

## Đưa lên mạng bằng Render (miễn phí)

Gói miễn phí của Render xoá mọi file khi dịch vụ tắt hoặc khởi động lại, nên dữ liệu phải lưu vào Postgres thay vì file.

1. **GitHub**: tạo tài khoản, tạo repository mới (để private cũng được), bấm "Add file" rồi "Upload files" và kéo cả thư mục này vào (giữ nguyên thư mục `public`). Không cần upload thư mục `data`.
2. **Render**: tạo tài khoản ở render.com, nên đăng nhập bằng GitHub.
3. **Tạo database**: New, chọn PostgreSQL, đặt tên `lich-ranh-db`, chọn gói Free, chọn một region (nhớ region này), bấm Create. Khi database sẵn sàng, mở trang của nó và copy **Internal Database URL**.
4. **Tạo web**: New, chọn Web Service, chọn repository vừa tạo. Điền:
   - Region: cùng region với database
   - Runtime: Node
   - Build Command: `npm install`
   - Start Command: `node server.js`
   - Instance Type: Free
   - Environment Variables: thêm `DATABASE_URL` và dán Internal Database URL vào
5. Bấm Create Web Service, đợi vài phút. Render cấp một link dạng `https://tên-của-bạn.onrender.com`. Mở link, nhập tên, chọn một ngày, rồi tải lại trang. Ngày vẫn còn là hệ thống đang lưu đúng.
6. Gửi link đó cho mọi người.

## Cần biết

- Web miễn phí tự tắt sau 15 phút không ai vào. Người vào đầu tiên sau đó phải chờ khoảng 1 phút.
- Database miễn phí của Render hết hạn sau 30 ngày kể từ lúc tạo. Đủ cho một lần chọn lịch, nhưng hãy chốt ngày xong rồi mới để nó hết hạn.
- Mỗi trình duyệt được tính là một người. Cùng một người mở bằng điện thoại và máy tính sẽ thành hai người, trừ khi chỉ dùng một thiết bị.
- Ai có link cũng sửa được dữ liệu của chính mình, nhưng không sửa được của người khác. Không có trang quản trị.
- Giới hạn 300 người, mỗi tên tối đa 40 ký tự.

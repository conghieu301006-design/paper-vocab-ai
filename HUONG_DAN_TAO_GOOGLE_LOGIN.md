# Hướng Dẫn Bật Đăng Nhập Google & Lưu Trữ Drive (Dành Cho Chủ Web — Làm 1 Lần Mất ~3 Phút)

Để cả bạn và tất cả bạn bè chỉ cần bấm nút **"Đăng nhập bằng tài khoản Google"** là ứng dụng tự động xin phép tạo thư mục **`PaperVocab`** trên Google Drive của từng người, bạn cần cấp cho đường link Netlify của bạn một mã định danh công khai (**Google OAuth Client ID**) hoàn toàn miễn phí từ Google:

---

## Bước 1: Bật Google Drive API trên Google Cloud
1. Mở trang **[Google Cloud Console — APIs & Services](https://console.cloud.google.com/apis/dashboard)** và đăng nhập bằng Gmail của bạn.
2. Ở góc trên bên trái (cạnh chữ *Google Cloud*), chọn Project có sẵn (ví dụ *Default Gemini Project*) hoặc bấm **New Project** -> đặt tên `PaperVocab` -> bấm **Create**.
3. Vào menu **Library** (Thư viện) ở cột trái -> gõ tìm **`Google Drive API`** -> bấm vào kết quả đầu tiên -> bấm nút màu xanh **Enable** (Bật).

---

## Bước 2: Khai báo tên ứng dụng hiển thị khi bạn bè đăng nhập
1. Ở cột menu trái, bấm vào **OAuth consent screen** (hoặc **Google Auth Platform -> Branding / Audience**).
2. Chọn loại **External** (Bên ngoài — để bạn bè dùng Gmail nào cũng đăng nhập được) -> bấm **Create**.
3. Điền 3 ô bắt buộc có dấu `*`:
   - **App name:** `PaperVocab AI`
   - **User support email:** Chọn Gmail của bạn.
   - **Developer contact information:** Nhập Gmail của bạn.
4. Bấm **Save and Continue** qua các bước tiếp theo đến cuối.
5. Quay lại mục **OAuth consent screen** (hoặc **Audience**), bấm nút **"Publish App"** -> **Confirm** để chuyển sang chế độ *In production*.
   > *(Vì ứng dụng chỉ xin quyền an toàn `drive.file` — chỉ tạo riêng thư mục `PaperVocab` mà không đọc file riêng tư khác — nên Google cho phép Publish ngay lập tức, bạn bè nào bấm Đăng nhập cũng vào thẳng mà không bị cảnh báo!).*

---

## Bước 3: Lấy mã `Client ID` gắn vào Web
1. Ở cột menu trái, vào **Credentials** (hoặc **Clients**) -> bấm **+ Create Credentials** -> chọn **OAuth client ID**.
2. Tại ô **Application type**, chọn **Web application**.
3. Tại mục **Authorized JavaScript origins** (Nguồn gốc JavaScript được phép), bấm **+ Add URI** và dán đường link Netlify của bạn vào (lưu ý **không** có dấu gạch chéo `/` ở cuối):
   - Ví dụ: `https://ten-web-cua-ban.netlify.app`
   - *(Nếu muốn test trên máy cá nhân qua localhost thì bấm + Add URI thêm `http://localhost:8000` hoặc `http://127.0.0.1:8000`).*
4. Bấm **Create** -> Sao chép chuỗi **Client ID** có dạng:
   `1234567890-abcdefg....apps.googleusercontent.com`

---

## Bước 4: Gắn cố định vào `app.js` để bạn bè không cần cài đặt gì thêm
1. Mở file **`app.js`** trong thư mục `PaperVocab-Web` bằng Notepad hoặc VS Code.
2. Ngay dòng số 18 ở đầu file, dán mã vừa copy vào giữa dấu ngoặc kép:
   ```javascript
   const DEFAULT_GOOGLE_CLIENT_ID = "1234567890-abcdefg....apps.googleusercontent.com";
   ```
3. Lưu file lại (`Ctrl + S`) và thả lại thư mục `PaperVocab-Web` vào mục **Deploys** của project trên Netlify.

Xong! Từ lúc này trở đi, bất kỳ ai mở link web lên và bấm nút **"Đăng nhập"** ở góc phải trên:
- Lần đầu tiên: Ứng dụng sẽ hỏi xin phép tạo thư mục **`PaperVocab`** ngay trên Google Drive của người đó.
- Sau khi bấm **Đồng ý**: Mọi file PDF tải lên, API Key, Highlight, khung Ghi chú và Sổ từ vựng sẽ nằm gọn trong thư mục `PaperVocab` trên Drive của chính người đó — đổi máy tính hay thậm chí đổi sang đường link web mới chỉ cần bấm Đăng nhập Google là toàn bộ dữ liệu quay về đầy đủ 100%!

# Hướng Dẫn Sử Dụng PaperVocab AI (Dành Cho Người Dùng)

Chào bạn! **PaperVocab AI** là ứng dụng đọc bài báo khoa học tiếng Anh (`.pdf`) tích hợp trợ lý AI chuyên ngành, giúp bạn tra cứu thuật ngữ chuẩn xác ngay khi đang đọc bài mà không bị đứt mạch tư duy, đồng thời tự động gom từ mới thành bộ Flashcard để ôn tập.

Ứng dụng hoạt động **100% trực tiếp trên trình duyệt** — không cần cài đặt phần mềm phức tạp, tài liệu PDF và khóa API của bạn chỉ nằm riêng trên máy tính của bạn.

---

## Phần 1: Cách lấy mã Gemini API Key miễn phí (Chỉ cần làm 1 lần đầu — mất ~30 giây)

Để ứng dụng dịch thuật nhanh và không bị giới hạn chung với người khác, mỗi người sẽ dùng 1 khóa API miễn phí riêng từ Google:

1. Mở đường dẫn chính thức của Google: **[https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)** và đăng nhập bằng tài khoản Gmail của bạn.
2. *(Nếu lần đầu truy cập, tích chọn đồng ý điều khoản và bấm **Continue**).*
3. Bấm nút **"Create API key"** (Tạo khóa API) ở góc trái phía trên của trang web.
   - Nếu trang hỏi chọn Project, bạn chỉ cần chọn project mặc định có sẵn **"Default Gemini Project"** rồi bấm **Create key**.
4. Màn hình hiện ra một chuỗi ký tự bắt đầu bằng `AQ....` -> bấm **Copy key** để sao chép.
5. Quay lại **PaperVocab AI**, bấm nút **`API Key`** ở góc trên bên phải -> dán mã vừa copy vào ô -> bấm **"Kiểm tra kết nối"** (thấy báo thành công màu xanh) rồi bấm **"Lưu & Bắt đầu dùng"**.

> **Lưu ý:** Gói miễn phí của Google cho phép tra cứu hàng trăm đến hàng nghìn lượt mỗi ngày hoàn toàn không mất phí và không cần thẻ ngân hàng.

---

## Phần 2: Tóm tắt các chức năng nổi bật của PaperVocab AI

1. **Tủ sách tự động lưu PDF & Nhớ toàn bộ từ đã dịch:**
   - Mỗi file PDF bạn mở đều tự động lưu vào **Tủ PDF** ngay trên trình duyệt. Lần sau mở lại chỉ mất 0.1 giây, tự nhảy đến đúng trang đang đọc dở và **những từ AI đã từng dịch trước đó sẽ hiện nghĩa tức thì (0 giây chờ, không tốn lượt gọi AI lại)**.
2. **Đọc hiểu ngữ cảnh bài báo tự động (2 tầng siêu tốc):**
   - Ngay khi mở file PDF, ứng dụng tự động quét Tiêu đề (Title), Tóm tắt (Abstract) và Từ khóa (Keywords) ở trang 1–2 để biết chính xác bạn đang đọc bài báo thuộc chuyên ngành nào (ví dụ: *Học máy, Y sinh, Kinh tế lượng, Chuyển đổi số, Tối ưu hóa...*).
   - Nhờ đó, cùng một từ tiếng Anh nhưng AI sẽ dịch đúng thuật ngữ của ngành đó (ví dụ từ *"head"* trong bài báo Transformer được dịch là *"đầu chú ý"*, còn trong bài Thủy lực dịch là *"cột áp"*).
3. **Bôi đen dịch tức thì ngay trên trang PDF:**
   - Hỗ trợ bôi đen mượt mà từng từ, cụm thuật ngữ chuyên ngành hoặc 1 câu ngắn (nếu bôi đen đoạn dài nhiều câu, ứng dụng ưu tiên hiện thanh Highlight/Note để tiết kiệm quota nhưng vẫn có nút bấm nếu bạn muốn dịch cả đoạn).
   - Hiển thị ngay tại chỗ: **Từ gốc**, **Từ loại**, **Nghĩa tiếng Việt sát chuyên ngành nhất** và **1 câu giải thích ngắn** về cách dùng từ đó trong câu đang đọc.
4. **Tô màu Highlight & Gắn mẩu Ghi chú (Note) trực tiếp lên bài báo:**
   - Bôi đen bất kỳ từ hoặc đoạn văn nào -> chọn **4 màu bút dạ quang Highlight** hoặc bấm **📝 Gắn Note** (có nút chèn nhanh bản dịch AI vào Note chỉ bằng 1 cú nhấp chuột).
   - Trên trang báo sẽ xuất hiện **mẩu ghim Note nhỏ** trỏ đúng vào đoạn chữ đó: **chỉ chuột (hover) vào ghim** là thẻ nội dung hiện ngay ở khoảng trống bên lề không che chữ đang đọc; bấm vào ghim để sửa hoặc xóa.
5. **Tải ngược lại file PDF có sẵn Highlight & Note (`Tải PDF + Note`):**
   - Xuất ra file `.pdf` hoàn chỉnh nhúng sẵn toàn bộ các dải màu tô sáng và Sticky Note tiếng Việt chuẩn Unicode — mở bằng Microsoft Edge, Chrome hay Adobe Acrobat Reader đều xem được nguyên vẹn.
6. **Sổ từ vựng theo chủ đề & Xuất Flashcard `.CSV`:**
   - Lưu từ mới kèm câu trích dẫn gốc ngay trong bài báo, tự động phân loại thành từng bộ theo tên chủ đề và chống lưu trùng lặp.
   - Tải xuống file `.csv` chuẩn tiếng Việt (mở trực tiếp trên **Microsoft Excel** không bao giờ lỗi font) hoặc nhập thẳng vào **Anki** và **Quizlet**.
7. **Cài thành App riêng trên máy tính (Không thanh địa chỉ, mở 1 chạm):**
   - Khi mở link web bằng **Google Chrome** hoặc **Microsoft Edge**, bấm nút **"Cài App"** trên thanh công cụ (hoặc biểu tượng cài đặt ở cuối thanh địa chỉ web) để đưa icon **PaperVocab AI** ra thẳng màn hình Desktop / thanh Taskbar như một phần mềm độc lập.

---

## Phần 3: Cách sử dụng từng bước hàng ngày

1. **Bước 1 — Mở bài báo (hoặc chọn từ Tủ PDF):** Kéo thả file `.pdf` vào màn hình, hoặc bấm **Tủ PDF** để mở tiếp các bài đang đọc dở. Dùng nút **`+` / `−`** để phóng to, thu nhỏ (màu Highlight và mẩu Note tự co giãn khớp 100%).
2. **Bước 2 — Bôi đen để Dịch, Tô màu hoặc Ghi chú:** Dùng chuột tô chọn từ/đoạn trên trang PDF:
   - Xem nghĩa chuyên ngành AI dịch tự động.
   - Bấm chấm tròn màu (**Vàng / Xanh lá / Xanh dương / Hồng**) để tô sáng, hoặc bấm **📝 Gắn Note** để đính mẩu ghi chú lên trang báo.
   - Bấm **"+ Lưu vào Flashcard"** nếu muốn đưa thuật ngữ đó vào sổ ôn tập từ vựng.
3. **Bước 3 — Tải file kết quả về máy:**
   - Bấm **"Tải PDF + Note"** trên thanh công cụ để lấy file PDF đã có đầy đủ các vệt bút nhớ và mẩu ghi chú của bạn.
   - Bấm **"Sổ từ"** hoặc **".CSV"** để xuất bảng từ vựng ra Excel / Anki / Quizlet.

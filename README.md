# PaperVocab AI — Trình Đọc Bài Báo Khoa Học & Dịch Chuyên Ngành AI

**PaperVocab AI** là ứng dụng Web App / PWA chạy **100% trực tiếp trên trình duyệt** (không cần server backend), hỗ trợ đọc bài báo khoa học định dạng `.pdf`, bôi đen từ/đoạn văn để dịch theo ngữ cảnh chuyên ngành bằng **Gemini API**, tô màu Highlight / gắn khung Note trực tiếp lên PDF, xuất file PDF kèm chú thích và đồng bộ toàn bộ dữ liệu vào thư mục riêng **`PaperVocab`** trên Google Drive của từng người dùng.

---

## Tính năng chính
- **Đọc hiểu ngữ cảnh 2 tầng:** Tự động trích xuất Title, Abstract & Keywords từ trang 1–2 bằng `PDF.js` và tóm tắt chuyên ngành qua Gemini REST API (có xoay vòng nhiều model dự phòng).
- **Khung dịch linh hoạt:** Tách riêng Box Văn bản gốc, Box Bản dịch đầy đủ, Box Giải thích ngữ cảnh; kéo di chuyển vị trí & phóng to/thu nhỏ tùy ý, tự động nhớ kích thước và tọa độ.
- **Highlight & Ghi chú không che chữ:** Hỗ trợ 4 màu bút dạ quang (`Multiply`) hoặc chế độ đóng khung viền mỏng `□` kèm chấm ký hiệu siêu nhỏ; trỏ chuột vào cụm từ là hiện thẻ ghi chú.
- **Tủ PDF & Nhớ từ đã dịch (`IndexedDB`):** Tự động lưu các bài báo đã mở, trang đang đọc dở và cache toàn bộ từ đã dịch để lần sau mở lại tra cứu trong 0 giây.
- **Xuất file hoàn chỉnh:**
  - `Tải PDF + Note`: Nhúng trực tiếp màu Highlight và Sticky Note tiếng Việt chuẩn Unicode vào file `.pdf` bằng `pdf-lib`.
  - `.CSV`: Xuất bảng từ vựng Flashcard chuẩn UTF-8 BOM cho Microsoft Excel, Anki và Quizlet.
- **Đồng bộ Google Drive (`drive.file`):** Đăng nhập bằng Google để tự động tạo và đồng bộ vào duy nhất thư mục `PaperVocab` trên Drive cá nhân.

---

## Cấu trúc mã nguồn
```text
PaperVocab-Web/
├── index.html                    # Giao diện chính (TailwindCSS CDN + PDF.js + pdf-lib)
├── style.css                     # CSS lớp phủ TextLayer, Highlight, Note & thanh cuộn
├── app.js                        # Toàn bộ logic đọc PDF, Gemini API, IndexedDB, Drive Sync
├── sw.js                         # Service Worker hỗ trợ PWA (Cài App ra Desktop)
├── manifest.json                 # Cấu hình Progressive Web App
├── icon.svg                      # Logo ứng dụng
├── privacy.html                  # Trang Chính sách bảo mật phục vụ Google OAuth
├── Huong_Dan_PaperVocab_AI.tex   # Mã nguồn LaTeX tài liệu hướng dẫn
├── Huong_Dan_PaperVocab_AI.pdf   # Bản PDF hướng dẫn sử dụng hoàn chỉnh
├── HUONG_DAN_SU_DUNG.md          # Hướng dẫn chi tiết cho người dùng cuối
└── HUONG_DAN_TAO_GOOGLE_LOGIN.md # Hướng dẫn tự cấu hình Google OAuth Client ID
```

---

## Cách bạn bè tự chạy & chỉnh sửa (Dành cho người muốn vọc code)

1. **Chạy thử ngay trên máy:** Mở thư mục dự án bằng **VS Code** → cài extension *Live Server* → bấm **Go Live** ở góc dưới phải (hoặc chạy `python -m http.server 8000`) rồi mở trình duyệt tại `http://localhost:8000`.
2. **Tự đưa lên Web miễn phí:**
   - Kéo thả thư mục lên **[Netlify Drop](https://app.netlify.com/drop)** hoặc bật **GitHub Pages** (`Settings -> Pages -> Deploy from branch main`).
3. **Cấu hình Google Login riêng (nếu bạn tự host sang link mới):**
   - Xem hướng dẫn trong `HUONG_DAN_TAO_GOOGLE_LOGIN.md` để tạo mã `Client ID` miễn phí và thay vào biến `DEFAULT_GOOGLE_CLIENT_ID` ở đầu file `app.js`.
4. **Cài đặt Gemini API Key:** Bấm nút **API Key** ngay trên giao diện web và dán mã miễn phí từ [Google AI Studio](https://aistudio.google.com/apikey).

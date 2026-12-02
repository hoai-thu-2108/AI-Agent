# AI Fashion Affiliate Agent -- MVP Blueprint

## 1. Mục tiêu dự án

Xây dựng một hệ thống **AI Fashion Creative Studio** hỗ trợ tạo nội dung
video affiliate thời trang từ sản phẩm trên Shopee và TikTok Shop.

MVP tập trung vào hai đầu việc chính:

1.  Tạo kịch bản video quảng bá sản phẩm bằng AI.
2.  Tạo hình ảnh và video AI có nhân vật KOC cố định, đồng thời giữ đúng
    đặc điểm của sản phẩm.

Các công đoạn tìm sản phẩm, chọn sản phẩm và đăng video lên nền tảng sẽ
được thực hiện thủ công trong giai đoạn đầu. Hệ thống vận hành theo mô
hình bán tự động, có bước người dùng kiểm tra và phê duyệt trước khi
chuyển sang công đoạn tiếp theo.

### 1.1. Phạm vi MVP

**Trong phạm vi:** - Nhập sản phẩm từ Shopee hoặc TikTok Shop bằng link,
hình ảnh và thông tin sản phẩm. - Phân tích thông tin và đặc điểm nhận
diện sản phẩm. - Quản lý hồ sơ nhân vật KOC AI. - Sinh ý tưởng, kịch bản
và storyboard. - Tạo hình ảnh KOC mặc/sử dụng sản phẩm. - Tạo video từ
hình ảnh theo từng phân cảnh. - Kiểm tra chất lượng nội dung và độ nhất
quán sản phẩm. - Ghép video, tạo caption, hashtag và CTA. - Xuất nội
dung để người dùng đăng thủ công.

**Chưa triển khai trong MVP:** - Tự động tìm sản phẩm/trend trên Shopee
và TikTok. - Tự động đăng video lên nền tảng. - Tự động quản lý link
affiliate và hoa hồng. - Tự động tối ưu chiến dịch dựa trên dữ liệu bán
hàng. - Tích hợp API chính thức của Shopee/TikTok nếu chưa có quyền truy
cập phù hợp.

## 2. Định hướng kiến trúc

### 2.1. Nguyên tắc thiết kế

-   Bắt đầu bằng **Modular Monolith**, chưa cần Microservices.
-   Tách riêng nghiệp vụ, workflow và các nhà cung cấp AI.
-   Có thể thay thế model/provider mà không phải sửa logic nghiệp vụ.
-   Mỗi bước tạo nội dung cần lưu trạng thái, kết quả và lịch sử phiên
    bản.
-   Có cơ chế retry, timeout và theo dõi tác vụ AI chạy bất đồng bộ.
-   Người dùng có quyền duyệt hoặc yêu cầu tạo lại ở các bước quan
    trọng.

### 2.2. Các Agent chính

| Agent | Trách nhiệm | Kết quả |
| --- | --- | --- |
| Main Orchestrator | Điều phối toàn bộ workflow và trạng thái chiến dịch | Workflow state |
| Product Understanding Agent | Phân tích sản phẩm, hình ảnh, thuộc tính và điểm bán hàng | Product Specification |
| Creative Director Agent | Đề xuất concept, hook, kịch bản và storyboard | Script + Storyboard |
| Video Quality Agent | Kiểm tra hình ảnh/video, độ nhất quán nhân vật và sản phẩm | Quality Report |
| Social Content Agent | Tạo caption, hashtag, CTA và nội dung đăng bài | Social Content |

Image Producer, Video Producer và TTS nên được thiết kế như các
**service/provider**, không nhất thiết phải là Agent độc lập.

### 2.3. Công nghệ đề xuất

| Thành phần | Công nghệ đề xuất | Ghi chú |
| --- | --- | --- |
| Frontend | React + TypeScript | Giao diện quản lý chiến dịch và studio |
| Backend | Python + FastAPI | API và xử lý workflow |
| Database | SQLite ở MVP | Có thể nâng cấp PostgreSQL |
| File Storage | Local Storage ở MVP | Có thể chuyển sang object storage |
| AI phân tích/kịch bản | Gemini API | Phân tích ảnh, nội dung và sinh kịch bản |
| Image Generation | Gemini Image hoặc provider phù hợp | Đóng gói qua adapter |
| Video Generation | Kling ưu tiên thử nghiệm; Veo là adapter thay thế | Phụ thuộc chất lượng, chi phí và quyền truy cập |
| Text-to-Speech | Provider TTS hỗ trợ tiếng Việt | Cần kiểm tra giọng đọc và quyền sử dụng |
| Video Composition | FFmpeg | Ghép cảnh, âm thanh, phụ đề và xuất file |

Đây là lựa chọn kiến trúc ban đầu, không phải cam kết cố định về nhà
cung cấp. Cần kiểm thử thực tế chất lượng, chi phí, giới hạn API và điều
khoản sử dụng trước khi chốt.

## 3. Quản lý nhân vật KOC AI

### 3.1. Hồ sơ nhân vật

Có thể sử dụng nhân vật KOC AI hiện có với tên làm việc **Sena Rin** làm
hồ sơ mặc định. Đây là nhân vật hư cấu, không đại diện cho người thật.

Thông tin tham khảo ban đầu: - Nữ, 26 tuổi. - Người Việt Nam. - Giọng
đọc tiếng Việt miền Bắc, thiên về giọng Hà Nội. - Phong cách tự nhiên,
gần gũi, phù hợp nội dung review thời trang. - Ngoại hình, khuôn mặt,
tóc, tỷ lệ cơ thể và đặc điểm nhận diện cần được cố định bằng bộ ảnh
tham chiếu.

Trang quản lý KOC cần cho phép cập nhật các thông tin trên, không
hard-code nhân vật vào hệ thống.

### 3.2. Bộ ảnh tham chiếu

Nên lưu tối thiểu: - Ảnh chính diện khuôn mặt. - Ảnh góc nghiêng
trái/phải. - Ảnh toàn thân chính diện. - Ảnh toàn thân góc nghiêng. -
Một số biểu cảm cơ bản. - Ảnh tham chiếu kiểu tóc và makeup.

### 3.3. Nguyên tắc nhất quán

**Cần cố định:** - Khuôn mặt và các đặc điểm nhận diện. - Kiểu tóc cơ
bản. - Tỷ lệ cơ thể. - Đặc điểm da và phong cách makeup. - Đặc trưng
giọng nói.

**Được phép thay đổi:** - Trang phục theo sản phẩm affiliate. - Phụ kiện
phù hợp với sản phẩm. - Bối cảnh, ánh sáng và góc máy. - Tư thế và biểu
cảm trong giới hạn cho phép.

Không nên cố định một bộ trang phục duy nhất cho KOC vì nhân vật cần mặc
nhiều sản phẩm khác nhau.

## 4. Product Fidelity Engine -- Bảo toàn đặc điểm sản phẩm

Đây là thành phần nghiệp vụ quan trọng nhất của hệ thống.

### 4.1. Thuộc tính phải được khóa

Tùy loại sản phẩm, cần lưu các thuộc tính nhận diện như: - Màu sắc chính
và màu sắc phụ. - Họa tiết, hoa văn và vị trí họa tiết. - Kiểu dáng và
form sản phẩm. - Chất liệu hoặc bề mặt nhìn thấy được. - Cổ áo, tay áo,
đường may. - Chiều dài, tỷ lệ và các chi tiết đặc trưng. - Logo, nhãn
hiệu và vị trí logo. - Các chi tiết phụ kiện đi kèm.

### 4.2. Thuộc tính được phép sáng tạo

-   Concept video.
-   Bối cảnh.
-   Ánh sáng.
-   Góc máy.
-   Tư thế KOC.
-   Cách chuyển cảnh.
-   Nhạc nền và nhịp dựng.
-   Hook, caption và CTA.

### 4.3. Cơ chế kiểm tra

1.  Phân tích ảnh gốc và tạo Product Specification.
2.  Người dùng kiểm tra, xác nhận các thuộc tính quan trọng.
3.  Đưa các thuộc tính đã xác nhận vào prompt tạo ảnh/video.
4.  So sánh ảnh/video sinh ra với ảnh sản phẩm gốc.
5.  Sinh Quality Report và đánh dấu lỗi cần kiểm tra.
6.  Người dùng duyệt hoặc yêu cầu tạo lại.

**Lưu ý:** AI tạo sinh không thể bảo đảm độ chính xác 100% cho mọi chi
tiết sản phẩm. Cần có bước kiểm tra của con người, đặc biệt với màu sắc,
họa tiết, logo, form dáng và chi tiết nhỏ. Trong MVP nên tránh các
chuyển động phức tạp như xoay 360 độ, chạy hoặc nhảy nếu chúng làm biến
dạng sản phẩm.

## 5. Workflow nghiệp vụ chính

### 5.1. Luồng tổng thể

```text
Product Input
    |
    v
Product Understanding
    |
    v
Product Specification
    |
    v
Creative Director
    |
    v
Script + Storyboard
    |
    v
[User Approval: Script]
    |
    v
Image Generation / Try-on
    |
    v
Image Quality Check
    |
    v
[User Approval: Images]
    |
    v
Image-to-Video Generation
    |
    v
Video Quality Check
    |
    v
Video Composition (FFmpeg)
    |
    v
Caption + Hashtag + CTA
    |
    v
Export
```

### 5.2. Chi tiết từng bước

| Bước | Tên bước | Mô tả | Kết quả |
| --- | --- | --- | --- |
| 1 | Product Input | Nhập link, ảnh và thông tin sản phẩm | Product Draft |
| 2 | Product Analysis | AI phân tích nội dung và ảnh sản phẩm | Product Analysis |
| 3 | Product Specification | Chuẩn hóa thuộc tính nhận diện | Product Spec |
| 4 | Creative Brief | Chọn mục tiêu, đối tượng và concept | Creative Brief |
| 5 | Script Generation | Sinh hook, lời thoại và CTA | Script |
| 6 | Storyboard | Chia kịch bản thành các phân cảnh | Storyboard |
| 7 | Script Approval | Người dùng duyệt hoặc yêu cầu sửa | Approved Script |
| 8 | Image Generation | Tạo ảnh KOC với sản phẩm | Generated Images |
| 9 | Image QC | Kiểm tra nhân vật và sản phẩm | Image QC Report |
| 10 | Image Approval | Người dùng duyệt ảnh | Approved Images |
| 11 | Video Generation | Tạo clip từ ảnh theo từng cảnh | Video Clips |
| 12 | Video QC | Kiểm tra lỗi hình ảnh và chuyển động | Video QC Report |
| 13 | Video Composition | Ghép cảnh, voice, nhạc và phụ đề | Final Video |
| 14 | Social Content | Tạo caption, hashtag và CTA | Social Content |
| 15 | Export | Xuất video và nội dung liên quan | Export Package |

## 6. Storyboard và cấu trúc dữ liệu

Mỗi phân cảnh nên có các trường:

| Trường | Ý nghĩa |
| --- | --- |
| scene_id | Mã phân cảnh |
| duration | Thời lượng |
| purpose | Mục đích của cảnh |
| visual | Mô tả hình ảnh |
| action | Hành động của KOC |
| camera | Góc máy/chuyển động camera |
| voice | Lời thoại |
| product_focus | Chi tiết sản phẩm cần làm nổi bật |
| image_prompt | Prompt tạo ảnh |
| video_prompt | Prompt tạo video |
| status | Trạng thái xử lý |

Ví dụ JSON minh họa:

```json
{
  "scene_id": "SC-01",
  "duration": 5,
  "purpose": "Hook",
  "visual": "KOC đứng trong bối cảnh cửa hàng thời trang tối giản",
  "action": "KOC nhìn vào camera và giới thiệu sản phẩm",
  "camera": "Medium shot, camera ổn định",
  "voice": "Một mẫu váy dễ mặc cho những ngày bạn muốn trông chỉn chu hơn.",
  "product_focus": ["màu sắc", "form dáng"],
  "image_prompt": "Prompt tạo ảnh được sinh từ Product Specification và KOC Profile",
  "video_prompt": "KOC nói tự nhiên, chuyển động nhẹ, không làm biến dạng sản phẩm",
  "status": "draft"
}
```

## 7. Các màn hình chính

### 7.1. Dashboard

Mục tiêu: theo dõi tình trạng sản xuất nội dung.

Thông tin nên có: - Tổng số chiến dịch. - Số video đang xử lý. - Số nội
dung chờ duyệt. - Số video đã hoàn thành. - Chi phí AI ước tính/thực
tế. - Danh sách chiến dịch gần đây. - Các tác vụ lỗi hoặc cần xử lý.

Không nên biến Dashboard thành màn hình doanh thu affiliate ở MVP vì hệ
thống chưa tự động thu thập dữ liệu bán hàng.

### 7.2. KOC AI

Mục tiêu: quản lý nhân vật KOC và bộ ảnh tham chiếu.

Chức năng: - Tạo/sửa hồ sơ KOC. - Quản lý ảnh tham chiếu. - Cấu hình
giọng nói. - Cấu hình phong cách thể hiện. - Xem trước nhân vật. - Quản
lý phiên bản hồ sơ.

### 7.3. Sản phẩm

Mục tiêu: quản lý sản phẩm đầu vào và Product Specification.

Chức năng: - Nhập link Shopee/TikTok. - Upload ảnh sản phẩm. - Nhập tên,
mô tả, giá và thông tin liên quan. - Chạy phân tích AI. - Xem và chỉnh
sửa thuộc tính sản phẩm. - Xác nhận thuộc tính cần bảo toàn.

### 7.4. Creative Studio

Mục tiêu: tạo concept, kịch bản và storyboard.

Chức năng: - Chọn sản phẩm và KOC. - Chọn mục tiêu video. - Chọn phong
cách nội dung. - Sinh ý tưởng và hook. - Sinh kịch bản. - Chỉnh sửa lời
thoại. - Sinh và chỉnh sửa storyboard. - Duyệt kịch bản.

### 7.5. Image Studio

Mục tiêu: tạo và kiểm tra hình ảnh KOC với sản phẩm.

Chức năng: - Tạo ảnh theo storyboard. - Chọn provider/model. - Xem các
phiên bản ảnh. - So sánh với ảnh sản phẩm gốc. - Xem cảnh báo về sai
lệch sản phẩm. - Duyệt hoặc tạo lại ảnh.

### 7.6. Video Studio

Mục tiêu: tạo và hoàn thiện video.

Chức năng: - Tạo clip theo từng phân cảnh. - Xem trạng thái tác vụ. -
Xem trước từng clip. - Chọn voice/TTS. - Ghép clip. - Thêm nhạc và phụ
đề. - Kiểm tra chất lượng video. - Xuất video cuối cùng.

### 7.7. Thư viện nội dung

-   Quản lý video, ảnh, script và storyboard.
-   Tìm kiếm theo sản phẩm, chiến dịch, KOC và trạng thái.
-   Xem lịch sử phiên bản.
-   Tải/xuất nội dung.

### 7.8. Báo cáo

-   Số lượng nội dung đã tạo.
-   Tỷ lệ nội dung được duyệt.
-   Số lần tạo lại.
-   Thời gian xử lý trung bình.
-   Chi phí theo chiến dịch/provider.
-   Thống kê lỗi chất lượng.

### 7.9. Cài đặt

-   Cấu hình API key.
-   Cấu hình provider AI.
-   Cấu hình model mặc định.
-   Cấu hình TTS.
-   Cấu hình thư mục lưu trữ.
-   Cấu hình tham số xuất video.

## 8. Cấu trúc thư mục đề xuất

```text
ai-fashion-affiliate/
├── frontend/
│   └── src/
│       ├── pages/
│       │   ├── Dashboard/
│       │   ├── ProductInput/
│       │   ├── KocManagement/
│       │   ├── CreativeStudio/
│       │   ├── ImageStudio/
│       │   ├── VideoStudio/
│       │   ├── ContentLibrary/
│       │   └── Reports/
│       ├── components/
│       ├── hooks/
│       ├── services/
│       └── types/
├── backend/
│   ├── agents/
│   ├── api/
│   ├── workflows/
│   ├── services/
│   ├── providers/
│   │   ├── image/
│   │   ├── video/
│   │   ├── llm/
│   │   └── tts/
│   ├── prompts/
│   ├── schemas/
│   ├── repositories/
│   └── tests/
├── data/
│   ├── characters/
│   │   └── sena_rin/
│   └── campaigns/
│       └── CAM-0001/
│           ├── product/
│           ├── references/
│           ├── scripts/
│           ├── images/
│           ├── videos/
│           └── exports/
├── docs/
│   ├── requirements.md
│   ├── architecture.md
│   ├── workflow.md
│   ├── database-design.md
│   ├── api-specification.md
│   ├── prompt-guidelines.md
│   └── test-cases.md
├── config/
├── .env.example
└── README.md
```

## 9. Database -- Các bảng chính

| Bảng | Mục đích |
| --- | --- |
| characters | Hồ sơ nhân vật KOC |
| products | Thông tin sản phẩm |
| product_images | Ảnh gốc và ảnh tham chiếu sản phẩm |
| product_specs | Thuộc tính sản phẩm đã phân tích/xác nhận |
| campaigns | Chiến dịch sản xuất nội dung |
| scripts | Kịch bản |
| storyboards | Phân cảnh |
| media_assets | Ảnh, video, audio và file xuất |
| generation_tasks | Tác vụ AI và trạng thái xử lý |
| approvals | Lịch sử duyệt |
| quality_reports | Kết quả kiểm tra chất lượng |
| social_contents | Caption, hashtag và CTA |

## 10. API nội bộ đề xuất

| Method | Endpoint | Mục đích |
| --- | --- | --- |
| POST | `/api/products` | Tạo sản phẩm |
| POST | `/api/products/{id}/analyze` | Phân tích sản phẩm |
| POST | `/api/campaigns` | Tạo chiến dịch |
| GET | `/api/campaigns/{id}` | Lấy thông tin chiến dịch |
| POST | `/api/campaigns/{id}/generate-script` | Sinh kịch bản |
| POST | `/api/campaigns/{id}/approve-script` | Duyệt kịch bản |
| POST | `/api/campaigns/{id}/generate-images` | Tạo hình ảnh |
| POST | `/api/campaigns/{id}/approve-images` | Duyệt hình ảnh |
| POST | `/api/campaigns/{id}/generate-video` | Tạo video |
| POST | `/api/campaigns/{id}/run-qc` | Kiểm tra chất lượng |
| POST | `/api/campaigns/{id}/generate-content` | Tạo caption/hashtag/CTA |
| POST | `/api/campaigns/{id}/export` | Xuất nội dung |
| GET | `/api/tasks/{id}` | Kiểm tra trạng thái tác vụ |

## 11. Yêu cầu xử lý tác vụ AI

Các tác vụ tạo ảnh/video thường chạy bất đồng bộ. Hệ thống cần: - Tạo
task record trước khi gọi provider. - Lưu provider, model, input, output
và trạng thái. - Hỗ trợ polling hoặc webhook tùy provider. - Có timeout
và retry có giới hạn. - Lưu lỗi kỹ thuật và thông tin phục vụ debug. -
Không làm mất trạng thái workflow khi backend khởi động lại. - Cho phép
người dùng tiếp tục từ bước gần nhất đã hoàn thành. - Theo dõi token,
credit hoặc chi phí nếu provider cung cấp dữ liệu.

Trạng thái tham khảo:

```text
draft
queued
processing
completed
failed
cancelled
approved
rejected
```

## 12. Quy cách video đầu ra

Thiết lập mặc định cho MVP: - Tỷ lệ: 9:16. - Độ phân giải: 1080 ×
1920. - Định dạng: MP4. - Video codec: H.264. - Audio codec: AAC. -
Frame rate: 30 fps. - Thời lượng tham khảo: 15--30 giây.

## 13. Kế hoạch triển khai MVP

| Giai đoạn | Nội dung | Ước lượng |
| --- | --- | --- |
| 1 | Khởi tạo project, database, UI framework và cấu trúc module | 2--3 ngày |
| 2 | Product Input, Product Understanding và Script Agent | 2--3 ngày |
| 3 | KOC Profile và Image Generation | 3--4 ngày |
| 4 | Video Generation và Video Composition | 3--4 ngày |
| 5 | Quality Check, Social Content và Export | 2--3 ngày |
| 6 | Tích hợp end-to-end, sửa lỗi và kiểm thử | 2--3 ngày |
| **Tổng** | | **14--20 ngày** |

## 14. Kiểm thử và tiêu chí nghiệm thu

### 14.1. Bộ sản phẩm kiểm thử

1.  Váy trơn một màu: kiểm tra màu sắc và form dáng.
2.  Váy có họa tiết hoa: kiểm tra hoa văn, mật độ và vị trí họa tiết.
3.  Giày sneaker: kiểm tra hình dáng, màu sắc, logo và chi tiết cấu tạo.

### 14.2. Test cases chính

| ID | Nội dung kiểm thử | Kết quả mong đợi |
| --- | --- | --- |
| TC01 | Tạo sản phẩm bằng cách upload ảnh | Lưu được sản phẩm và ảnh |
| TC02 | Phân tích ảnh sản phẩm | Sinh được Product Specification |
| TC03 | Chỉnh sửa thuộc tính sản phẩm | Lưu được thông tin đã xác nhận |
| TC04 | Tạo chiến dịch với KOC | Liên kết đúng sản phẩm và KOC |
| TC05 | Sinh concept và hook | Có nội dung phù hợp sản phẩm |
| TC06 | Sinh kịch bản | Có lời thoại, CTA và thời lượng |
| TC07 | Sinh storyboard | Phân chia được các cảnh |
| TC08 | Duyệt kịch bản | Workflow chuyển sang bước tiếp theo |
| TC09 | Tạo ảnh KOC | Tạo được ảnh theo prompt và ảnh tham chiếu |
| TC10 | Kiểm tra Product Fidelity | Phát hiện/cảnh báo sai lệch đáng chú ý |
| TC11 | Duyệt ảnh | Chỉ ảnh được duyệt mới dùng cho bước video |
| TC12 | Tạo video | Tạo được clip theo phân cảnh |
| TC13 | Ghép và xuất video | Xuất đúng định dạng cấu hình |
| TC14 | Tạo social content | Có caption, hashtag và CTA |

### 14.3. Tiêu chí nghiệm thu tổng thể

-   Người dùng có thể tạo một chiến dịch từ đầu đến cuối.
-   Có thể quản lý ít nhất một KOC và nhiều sản phẩm.
-   Kịch bản và storyboard có thể chỉnh sửa trước khi tạo media.
-   Có bước duyệt ảnh và video.
-   Có thể xem lại lịch sử tạo nội dung.
-   Có thể truy vết provider/model và lỗi của từng tác vụ.
-   Video đầu ra đáp ứng cấu hình đã chọn.
-   Hệ thống không tự động chuyển qua bước quan trọng khi chưa có phê
    duyệt cần thiết.

## 15. Quản lý chi phí

Mỗi generation task nên lưu: - Provider và model. - Loại tác vụ. - Thời
điểm chạy. - Thời lượng hoặc số lượng output. - Token/credit nếu có. -
Chi phí provider trả về hoặc chi phí ước tính. - Campaign ID liên quan.

## 16. Rủi ro và biện pháp kiểm soát

| Rủi ro | Ảnh hưởng | Biện pháp |
| --- | --- | --- |
| AI làm sai màu/họa tiết sản phẩm | Video không đúng hàng thực tế | Product Specification, ảnh tham chiếu và QC |
| KOC thay đổi khuôn mặt giữa các cảnh | Nội dung thiếu nhất quán | Dùng character reference và kiểm tra từng cảnh |
| Video provider xử lý lâu/thất bại | Workflow bị gián đoạn | Async task, retry, timeout và lưu trạng thái |
| Chi phí tạo video cao | Vượt ngân sách | Giới hạn số lần tạo lại và theo dõi chi phí |
| API thay đổi hoặc bị giới hạn | Gián đoạn hệ thống | Provider Adapter và cấu hình thay thế |
| Chuyển động làm biến dạng sản phẩm | Sai lệch hình ảnh | Dùng chuyển động nhẹ, camera ổn định và QC |

## 17. Roadmap sau MVP

1.  **Trend Scout Agent:** tìm và phân tích trend nội dung.
2.  **Product Analyst Agent:** đánh giá sản phẩm affiliate dựa trên dữ liệu và tiêu chí kinh doanh.
3.  **Shopee/TikTok Integration:** lấy thông tin sản phẩm tự động khi có API/quyền truy cập phù hợp.
4.  **Campaign Optimization:** phân tích hiệu quả nội dung và đề xuất cải thiện.
5.  **Publishing Integration:** hỗ trợ đăng nội dung khi nền tảng và quyền truy cập cho phép.


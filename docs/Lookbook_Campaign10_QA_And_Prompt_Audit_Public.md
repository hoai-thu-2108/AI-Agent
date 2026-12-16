# Campaign #10 — Rà soát QA và prompt Lookbook

Tóm tắt công khai của đợt rà soát ngày 13/12/2026. Các mốc và kết quả trong tài liệu mô tả campaign được kiểm tra tại thời điểm đó.

## Phạm vi

Đợt rà soát đối chiếu một lượt QA ảnh gồm bảy Look với một lượt xem tám clip nguồn và bản dựng Paper-Doll. Hai tập dữ liệu có phạm vi riêng. Kết quả QA ảnh đánh giá nhận diện và trang phục trên khung tĩnh. Việc xem clip bổ sung bằng chứng về biểu cảm, động tác và phần footage thực tế xuất hiện trong bản dựng.

## Những gì quan sát được

| Quan sát | Bài học áp dụng |
| --- | --- |
| Cả bảy Look trong lượt QA ảnh đều có trạng thái đạt theo tiêu chí lúc đó. Một số ảnh vẫn có khác biệt về chi tiết ren, đường viền và tỷ lệ nhìn thấy trong khung hình. | Đọc lý do trừ điểm theo từng nhóm. Đối chiếu ảnh outfit, khuôn mặt và keyframe riêng khi cần sửa. |
| Một số clip nguồn có chuyển ánh mắt, cúi đầu hoặc tương tác với trang phục sau đoạn mở. Phần thành phẩm chủ yếu giữ khoảng 1,4 giây đầu mỗi Look, trong khi nhiều cử chỉ rõ hơn xuất hiện khoảng 1,5–2,5 giây. | Khi thấy biểu cảm lặp, đối chiếu clip nguồn với phần được giữ trong bản dựng. Ghi mốc theo thời lượng thực của từng bản. |
| Một clip nguồn xuất hiện vân và dấu hiệu nhận diện túi khác với ảnh tham chiếu. | Kiểm tra tính liên tục của phụ kiện trong video, kể cả khi ảnh đầu đã đạt. |
| Có cảnh chữ chồng lên vùng trang phục sáng và khó đọc. | Kiểm tra khả năng đọc chữ và mức độ nhìn rõ sản phẩm trên bản xuất ở tỷ lệ màn hình đích. |
| Trong mẫu được so sánh, một số khung có sắc da phẳng và sáng hơn mong đợi. | Giữ tông da và makeup đã chọn. Đối chiếu độ bóng, kết cấu da và hướng sáng trên keyframe trước khi đánh giá clip. |

## Kiểm tra khi sửa prompt và QA

1. Đối chiếu cảnh mở với keyframe đã duyệt, gồm vị trí nhân vật, chân trụ, tay và hướng nhìn.
2. Dùng một mục đích rõ cho mỗi cảnh. Sắp xếp các nhịp bắt buộc của template quanh hành động khoe sản phẩm và cho phép biểu cảm dịu xuống sau cao điểm.
3. Giữ thiết kế, màu, độ dài gấu và phụ kiện theo ảnh tham chiếu. Cho phép vải và tóc phản ứng theo chuyển động.
4. Kiểm tra prompt cuối qua từng đường xuất đang hỗ trợ. So cụ thể trạng thái mở cảnh, thời lượng và chỉ dẫn thoại.
5. Khi đánh giá A/B, giữ cùng ảnh nguồn và cấu hình render. Xem ở tốc độ thường trước, ghi mốc lỗi và phân biệt bằng chứng từ ảnh tĩnh, clip nguồn và bản dựng.

Các điểm về trim, chữ và nhịp dựng là ghi nhận lịch sử để dùng khi review hậu kỳ. Phạm vi triển khai hậu kỳ được quản lý riêng trong [kế hoạch Human Realism V4](../Human_Realism_V4_Antigravity_Implementation_Plan.md).

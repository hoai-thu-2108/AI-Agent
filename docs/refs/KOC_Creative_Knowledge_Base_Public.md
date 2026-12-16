# Creative Knowledge Base — Thiết kế cảnh thời trang ngắn

Tóm tắt công khai các mẫu kể chuyện, hành động và chỉ dẫn prompt đã dùng để thiết kế AI Fashion Creative Studio. Ví dụ bên dưới được viết mới để minh họa các nguyên tắc.

## Phạm vi tham chiếu

Bản tổng hợp ban đầu mô tả **24 video và một mẫu audio**. Sau hai batch bổ sung, tập phân tích chính gồm **34 video và hai mẫu audio**, tổng cộng 36 mục. Ba video mẫu Lookbook dùng cho blueprint được phân tích riêng. Khi tính thêm nhóm đó, kho tham chiếu của dự án có **39 mục**. Đây là dữ liệu quan sát để phát triển prompt và thiết kế ca kiểm thử.

## Chọn cách kể theo sản phẩm

| Dạng nội dung | Mở cảnh | Phần chứng minh |
| --- | --- | --- |
| Phối một món theo nhiều hoàn cảnh | Nêu tình huống mặc hoặc cho thấy kết quả phối trước | Mỗi Look làm rõ một cách phối. Giữ góc máy tương đương khi cần so sánh |
| Review phom và chất liệu | Đặt một câu hỏi cụ thể về độ rủ, độ ôm hoặc cách chọn | Dùng toàn thân cho tỷ lệ, cận cảnh cho cấu tạo. Cho tay chạm đúng chi tiết đang được nhắc đến |
| So sánh nhiều món | Nêu tiêu chí chọn và giữ cùng cách quan sát | Trình bày một điểm phù hợp và một điểm cần cân nhắc của mỗi món |
| Thử giày hoặc mở hộp | Cho thấy đôi giày hoặc chi tiết muốn kiểm tra ngay đầu cảnh | Dùng góc thấp để thấy đế, quai hoặc bước chân. Giữ tiếp xúc với sàn khi nhân vật chuyển trụ |

Lời dẫn nên ngắn, dùng cách nói tự nhiên và đặt nhận xét vào hoàn cảnh cụ thể. Ví dụ mới cho cảnh review là *Nếu bạn hay mặc áo khoác bên ngoài thì để ý độ rộng ở vai. Mình thử đưa tay lên để bạn nhìn rõ hơn.* Chỉ khẳng định đặc tính đã có bằng chứng. Video mô phỏng có thể minh họa thiết kế và cách phối.

## Từ ý tưởng đến prompt từng cảnh

- **Mục đích** — Ghi chi tiết người xem cần nhận ra, chẳng hạn độ rủ của tà váy. Chọn một hành động chính phục vụ mục đích đó.
- **Khung mở** — Dựa vào bố cục và tư thế của ảnh đầu. Nếu nhân vật đã đứng giữa khung, yêu cầu chuyển động có thể bắt đầu từ vị trí đó.
- **Ánh mắt và biểu cảm** — Cho nhân vật nhìn về chi tiết hoặc người đang tương tác. Một nụ cười thoáng hay một nhịp thư giãn có thể đủ để hoàn thành cảnh.
- **Trọng lượng và vật liệu** — Chỉ rõ chân đang chịu lực khi chuyển trọng tâm. Cho tóc, vải và phụ kiện chuyển động theo người, rồi lắng xuống.
- **Camera** — Chọn chuyển động máy hỗ trợ điểm nhìn. Dùng máy cố định cho match cut và ưu tiên nhìn rõ sản phẩm khi hành động đã phức tạp.
- **Tính liên tục** — Giữ nhận diện, tông da, makeup, thiết kế outfit và phụ kiện. Tách các đặc điểm cần khóa khỏi biểu cảm và chuyển động tự nhiên.
- **Nhịp cảnh** — Chọn số cảnh theo nội dung cần chứng minh. Giữ các beat bắt buộc của blueprint. Với cảnh nhìn sản phẩm, dùng khoảng nghỉ ngắn để giữ chi tiết trong khung lâu đủ xem.

Ví dụ mới cho clip khoe độ rủ. *Xu chuyển trọng lượng sang chân đang đứng vững rồi xoay nhẹ. Mắt nhìn theo tà váy. Vải đi theo thân người và lắng xuống khi cô dừng. Máy giữ khung toàn thân.*

## Lời thoại và âm thanh

| Chế độ | Chỉ dẫn chính |
| --- | --- |
| Nói trực tiếp | Dùng khung từ ngực trở lên và lời thuần Việt. Với clip 8 giây của Studio, mục tiêu 18–24 từ, tối đa 26. Chừa nhịp khép câu và giữ khóa giọng của dự án |
| Voiceover kèm B-roll | Đồng bộ cử chỉ chứng minh với lời dẫn. Giữ môi thư giãn theo quy tắc của chế độ |
| Hình ảnh và nhạc | Giữ diễn xuất tự nhiên, không sinh tiếng nói hay hát. Đặt nhạc ở bước dựng |
| Foley tùy chọn | Chọn âm có nguồn thấy được trong hình, chẳng hạn tiếng vải khi tay chạm hoặc tiếng bước khi giày tiếp đất |

## Kiểm tra đầu ra

1. Đối chiếu hành động, tư thế và kích thước khung với sản phẩm cần khoe. Kiểm tra ánh sáng, chân trụ và điểm tiếp xúc trên keyframe.
2. Xem clip ở tốc độ thường để phát hiện cười giữ lâu, đổi dáng dồn dập, chuyển trọng tâm thiếu thuyết phục hoặc biến dạng outfit.
3. Ghi lỗi theo mốc thời gian clip nguồn. Khi có bản dựng, truy lại đoạn nguồn trước khi quy lỗi cho prompt hoặc cách dựng.
4. So hai phương án bằng cùng ảnh đầu, thời lượng và cài đặt. Ghi tiêu chí bị che khuất hoặc thiếu dữ kiện để lần sau kiểm chứng.

Quy tắc triển khai và nghiệm thu theo từng giai đoạn nằm trong [kế hoạch Human Realism V4](../../Human_Realism_V4_Antigravity_Implementation_Plan.md).

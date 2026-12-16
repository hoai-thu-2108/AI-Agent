# Rà sâu timeline Veo và kho video ref · commit `7c0b041`

## Kết luận về timeline Anti đã bổ sung

**Đã có mốc thời gian trong cả ba prompt, nhưng chưa có chỉ đạo hành động đến từng giây.** Hai cảnh 8 giây vẫn dùng ba đoạn cũ. Cảnh 4 giây có ba đoạn bao kín clip. Đó là timeline mức phân đoạn, hữu ích hơn một đoạn văn chung, nhưng các việc về mắt, tay, chân và vải vẫn được thả vào phần bổ sung ngoài mốc. Đặc biệt, bài toán là chỉ rõ hành động đang ở trạng thái nào ở mỗi giây. Một tư thế giữ, ánh mắt ổn định hoặc vải đang lắng xuống đều là trạng thái hợp lệ.

| Cảnh | Các mốc thực tế trong prompt | Đã làm được | Còn thiếu hoặc mâu thuẫn |
| --- | --- | --- | --- |
| 1 · Hook cầm váy | 0–2,5 / 2,5–5,5 / 5,5–8 | Có động tác mở, đung đưa váy và tín hiệu chờ reveal. Máy cố định thuận lợi để cắt nối. | Khoảng đầu chưa chỉ rõ lúc nhìn váy hay nhìn máy. Nháy mắt ở giây 5 trong cue nhưng từ 5,5 trong timeline. Chưa xác định tay giữ móc, điểm cắt và tư thế cuối để nối cảnh 2. Gấu váy đang treo bị khóa theo đầu gối/chân. Foley giày thiếu hành động tương ứng. |
| 2 · Reveal | 0–1,5 / 1,5–3,2 / 3,2–4 | Có bước với quán tính, xoay để lộ dáng eo và lớp tà, có đoạn giữ cuối. | Gọi là beat-drop nhưng hành động chính tới 1,5 giây. Sau đó còn danh sách vuốt váy, chỉnh túi, vắt chân, vuốt tóc mà không có mốc, tay rảnh hay điểm tựa. Self-zoom và xoay dễ cạnh tranh với mục tiêu nhìn đủ giày và gấu. Chưa định rõ pose đầu nối từ cảnh 1 hoặc mốc hạ chân trước khi xoay. |
| 3 · Cận cổ và tay organza | 0–2,5 / 2,5–5,5 / 5,5–8 | Có trình tự nhìn chi tiết, chạm, rồi nhìn lại máy. Khung chest-up có thể thấy đường viền và tay áo. | Mắt nhìn vai 2,5 giây trước khi ngón tay chạm trong timeline, cue lại nói nhìn tay đang chạm 2 giây. Vén tóc và chạm ngọc bị gom chung, dễ che chi tiết. Thiếu đoạn khung ổn định cho người xem đọc chất vải. Audio vừa yêu cầu tiếng vải vừa gắn preset gót giày. |

Cả ba prompt giữ được định danh Xu, bối cảnh, đặc điểm váy và chỉ dẫn không thoại/không nhạc. Khóa hình học hữu ích ở cảnh đúng khung. Ba bản dài khoảng 950–970 đơn vị tách theo khoảng trắng và lặp nhiều câu khóa. Character DNA yêu cầu mặt mộc ngay cạnh makeup soft-glam. Yêu cầu cười khép môi suốt clip và tay luôn chuyển động còn lấn át nhịp nghỉ vốn có ở các ref thật. Đây là các điểm xung đột trong prompt. Cần xem clip render để xác định chúng tạo lỗi nào trên video.

## Đối chiếu code với đầu ra

1. `creative-director.ts:146, 179, 343–351` và `veo-prompt-craft.skill.ts:145–162` đã hướng model về bốn khoảng 2 giây cho clip 8 giây, hai hoặc ba khoảng cho clip 4 giây. Yêu cầu hiện nằm trong mô tả trường chuỗi và system prompt. Schema chưa có từng mốc để validate.
2. `veo-prompt-builder.ts:41–44, 150–175` chỉ tìm hai khoảng đầu có hình dạng phù hợp với regex. Chạy hai regex trên dòng PACING của cả ba bản đều cho kết quả đúng/đúng. Vì thế 0–2,5 và 2,5–5,5 của brief cũ đủ để giữ nguyên cả chuỗi, kể cả khi phần sau thiếu hoặc chứa audio và lời thoại cũ. Ngược lại, format khác có thể khiến builder chèn cả timeline mới lẫn prompt cũ.
3. `veo-prompt-builder.ts:60–108` có timeline dự phòng, nhưng động tác mặc định thiên về đổi trụ, chạm cổ/tay áo, vén tóc và cười. Nó chưa biết váy đang treo hay đang mặc, tay nào bận và món nào đang trong khung. Nhánh dự phòng có thể vô tình làm ba cảnh giống nhau hơn.
4. `beat-choreography.ts:188–199` có mốc lỗi ở clip mở đúng beat drop, ví dụ 4–4,5 rồi 4,5–4,0 giây. Với beat drop trong clip, phần hồi cũng có thể bắt đầu trước drop. Nên tách thời gian cục bộ 0–4/8 của Veo khỏi vị trí 8–12 hay 12–20 của clip trên video dựng. Mốc nhạc tại điểm cắt thuộc hậu kỳ.
5. `creative-director.ts:388–401, 492–493` và `veo-prompt-builder.ts:113–122` có thể ưu tiên thời lượng gợi ý và thời lượng đã chỉnh theo thứ tự khác nhau. `video-producer.ts:607–626` chưa truyền thời lượng rõ vào request render. Cần một thời lượng chuẩn cho mỗi đường xuất và kiểm tra thời lượng MP4 thực tế. Hiện chưa có kết quả render để xác nhận model sẽ bám các mốc.

## Kho ref đã học được gì và còn bỏ lỡ gì

Đối chiếu Knowledge Base, sáu báo cáo batch và các khung hình lấy mẫu trực tiếp từ kho local. Kho chứa **34 MP4 và 2 MP3**. Hai bản MP3 là nguồn tham chiếu âm nhạc. Dùng khung hình lấy mẫu để kiểm tra bố cục, trạng thái sản phẩm và trình tự chuyển cảnh. Nhận định về âm thanh hoặc vi biểu cảm ngắn dựa thêm trên ghi chú batch.

| Nhóm ref | Điều hệ thống đã lấy được | Điều chưa chuyển thành chỉ dẫn có thể kiểm tra |
| --- | --- | --- |
| Before/after, reveal, nhạc · 02, 03, 11, 14, 16, 20, 29, 35 | Nháy mắt, nhún, pose tự tin, chuyển look trên beat. | Các ref có hình ảnh mở tạo tương phản hoặc cho thấy món ngay, cử chỉ kích hoạt cắt và pose nhận ở clip kế. Prompt đang mô tả từng clip riêng, chưa có cặp pose khớp nhau hoặc điểm cắt cụ thể. Ref 16 có biểu cảm playful hợp concept. Dùng nó có chủ đích chứ không mặc định mọi đoạn visual music đều nháy và cười. |
| Váy trên móc, cho thấy cấu tạo · 33, 38 | Đu đưa vải và giữ chi tiết organza. | Ref 33 dùng chuyển động để phân biệt các lớp. Ref 38 để vị trí móc ổn định và dùng nhịp cắt. Hệ thống chưa phân biệt trạng thái “treo/cầm” với “đang mặc”, hoặc chọn hành động theo điều cần thấy như độ trong và độ tách lớp. |
| Váy đang mặc, chuyển động có trọng lượng · 04, 12, 19, 28 | Xoay 3/4, self-zoom, xòe tà, ngước nhìn. | Ref 12 có khoảng dừng và thay đổi cỡ cảnh nhờ người tiến, xoay, lùi. Ref 28 thêm góc nhìn bằng gương. Bản hiện tại hay xếp nhiều chuyển động chung một nhịp. Kho nên lưu chân trụ, hướng xoay, đạo cụ thực tế và cách quán tính kết thúc. |
| Candid · 23, 24, 25, 26 | Vén tóc, tương tác đạo cụ, nhìn lệch camera và cười chốt. | Tay trong các ref có lý do để chuyển động. Điện thoại, ly, tóc hoặc gấu có sẵn và phục vụ điều đang làm. Chuyển ngữ cảnh sang căn hộ chỉ khi Frame 1 có vật tương ứng. Góc nhìn và nụ cười thay đổi theo việc đang làm, có lúc Xu hoàn toàn tập trung vào sản phẩm. |
| Macro và chứng minh chi tiết · 05, 15, 18, 33, 36, 37 | Vuốt vải, sờ vai, chỉ cổ áo, khoe kết cấu. | Ref tách cảnh nói, cảnh mặc, cảnh cận và cảnh kiểm tra để mỗi góc trả lời một câu hỏi. Cần ghi mục đích nhìn thấy được, như ánh sáng xuyên phần tay organza, và xác định ngón tay chạm đâu, khi nào rời khung và đoạn giữ để nhìn. Các tuyên bố về tính năng sản phẩm cần bằng chứng thực. |
| Giày và tháo/mở vật thể · 06, 07, 08, 17, 18 | Nhấc gót, xoay cổ chân, bước và chỉnh tay áo. | Một số góc hoàn toàn không có mặt và chuyển động chính nằm ở cổ chân hoặc vật thể. Cần nhánh riêng cho chân/tay/cận vật để bỏ cue cười, vén tóc hay hướng mắt vào máy. |
| Review nói và mẫu đối chứng · 05, 10, 30, 36, 37 | Khóa lip-sync và đưa vào các cue ánh mắt, nhướng mày, chớp mắt. | Học theo vai trò biểu cảm khi nói, như tập trung lúc kiểm tra, hơi nghi ngờ trước khi thử và xác nhận sau khi quan sát. `ref-10` là đối chứng để tìm mặt cứng, tay lệch và biểu cảm không ăn nhập. Giữ chest-up và khóa giọng riêng cho cảnh có thoại. |

## Điều kiện nghiệm thu cho Anti

- Mỗi clip có một timeline chính, dùng thời gian nội bộ. Clip 4 giây phủ 0–1 / 1–2 / 2–3 / 3–4. Clip 8 giây phủ đến 8 theo cùng quy ước. Cho phép nhóm các giây liền nhau khi diễn biến liên tục, nhưng vẫn phải đọc ra ở giây nào mắt đổi hướng, tay bắt đầu hoặc kết thúc và người xem có thời gian cho chi tiết nào.
- Mỗi mốc nên ghi hành động hoặc trạng thái đang duy trì, và chỉ thêm mắt, tay, máy hay âm thanh khi có thay đổi liên quan. Các mốc tiếp nối được với nhau, vừa thời lượng và tương thích Frame 1. Khung cận có thể giữ chi tiết để xem. B-roll yên tĩnh có thể giữ môi thả lỏng.
- Ưu tiên kho theo vai trò cảnh → trạng thái sản phẩm → khung hình → tay/đạo cụ → phong cách biểu cảm → BPM. Gắn cho mỗi mục ref, mốc quan sát, điều kiện vào và tư thế ra. Chọn một hành động chính rồi thêm động tác phụ nếu còn thời gian và có lý do. Giữ ref để truy ngược trong Studio, phần copy sang Veo chỉ cần chỉ dẫn cảnh.
- Tách cue nối giữa các cảnh khỏi chỉ dẫn trong một clip. Cảnh 1 và 2 cần quan hệ rõ về vị trí trong khung và điểm cắt. Cảnh 3 cần chi tiết đủ rõ và có thể giữ một nhịp. Kiểm tra ASMR theo sự kiện nhìn thấy và chọn khóa sản phẩm/dáng người theo đúng góc máy.
- Chạy thử bộ tình huống 4/8 giây, brief cũ và brief sửa lại, beat drop đầu/giữa/cuối, shot móc/toàn thân/cận và cảnh nói. Kiểm tra đầu ra Copy Prompt lẫn Auto Veo. Sau đó so render cùng Frame 1 theo các tiêu chí chân trụ, độ trễ của vải, mắt–tay cùng mục tiêu, thời lượng thực và chất lượng điểm cắt.

Phạm vi kiểm tra đến prompt xuất ra, logic repo và kho tham chiếu. Chưa có keyframe được dùng cho ba lần render hoặc MP4 Veo tương ứng để kiểm tra hiệu quả hình ảnh và timing thực tế.

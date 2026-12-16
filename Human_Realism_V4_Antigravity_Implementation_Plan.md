# Human Realism V4 — Kế hoạch triển khai cho Antigravity

**Dự án** AI Fashion Creative Studio · **Bản rà soát** 16/12/2026 · **Trạng thái** Đặc tả bàn giao.
**Phạm vi** Toàn bộ luồng tạo prompt ảnh và video của campaign mới. Antigravity chịu trách nhiệm triển khai, kiểm thử và báo cáo từng giai đoạn. Chủ dự án duyệt commit, push và triển khai production.

## 1. Kết quả cần đạt

Xu cần có vẻ đang làm một việc cụ thể trong khung hình. Người xem thấy được dáng đồ, chất liệu hoặc cách sử dụng sản phẩm. Ánh mắt, biểu cảm, tư thế và chuyển động phụ đi theo việc đó. Giữ nhận diện Xu, độ chính xác sản phẩm, phong cách đã chọn và nhịp của template.

| Đợt | Đầu ra bắt buộc | Điều kiện kết thúc |
|---|---|---|
| P0 | Quy tắc dùng chung, kế hoạch diễn xuất từng cảnh, prompt ảnh và video nhất quán trên mọi đường xuất | Kiểm tra được prompt cuối, đúng chế độ, hết xung đột đã biết trên bộ mẫu, dữ liệu cũ đọc được |
| P1 | Critic trước render, QA ảnh và giao diện sửa có xem trước | Phát hiện đúng lỗi có bằng chứng, xử lý được cảnh thiếu dữ liệu và sửa không mất thông tin |
| P2.1 | QA chuyển động clip nguồn theo yêu cầu và phản hồi cho lần sinh sau | Báo đúng clip và timestamp nguồn, xem được lỗi và copy prompt sửa |
| P2.2–P2.3 · Đợt riêng | Agent 06 chọn đoạn, trim, kiểm tra footage lặp và QA bản dựng | Nghiệm thu khi có prompt hậu kỳ riêng |

Đây là cải tiến quy tắc, ví dụ, cơ chế ghép prompt và phản hồi QA. Không cần fine-tune model. Điểm prompt là chỉ báo rủi ro. Chỉ đánh giá hiệu quả thực tế sau khi xem video đã render. Không cam kết loại bỏ hoàn toàn dấu hiệu AI.

### Việc đầu tiên khi nhận bàn giao

1. Đọc `AGENTS.md`, kiểm tra `git status --short`, `git diff --stat` và diff các file định sửa. Tại thời điểm lập kế hoạch, `AGENTS.md`, `src/lib/ai/video-producer.ts` và `src/lib/lookbook-prompt.ts` đã có thay đổi local. Bảo toàn phần đang làm, đối chiếu lại trước khi áp dụng các nhận định dưới đây.
2. Ghi nhận baseline bằng fixture ẩn danh cho mỗi nhánh ở mục 10. Lưu prompt ảnh, prompt video thô và bản cuối đi qua từng đường xuất. Ghi lại phiên bản code, cấu hình và kết quả build ban đầu. Phân biệt lỗi có sẵn với lỗi mới.
3. Dùng tài liệu nội bộ `docs/refs/KOC_24_Refs_Creative_Knowledge_Base.md` và `docs/refs/Lookbook_3_Templates_Deep_Analysis.md` khi đối chiếu nhịp template. Chỉ dùng tài sản local được phép. Không đưa media, URL riêng, DNA thô, thông tin đăng nhập hoặc secrets vào repo công khai.
4. Triển khai ngay theo thứ tự P0 → P1 → P2.1. Dừng và báo cáo sau khi nghiệm thu P2.1. P2.2–P2.3 chỉ triển khai khi nhận prompt hậu kỳ riêng. Mỗi đợt hoàn thành kiểm thử tại mục 10, ghi rõ mục nào cần render thật. Chỉ chạy tác vụ sinh media có chi phí khi đã được chủ dự án cho phép. Không tự commit, push, deploy hay ghi đè campaign thật.

### Phân công agent và model

| Model | Vai trò | Phạm vi công việc |
|---|---|---|
| **Gemini 4 Neon High** | Agent chính | Rà các đường tạo prompt, chốt quy tắc và hợp đồng dữ liệu dùng chung. Xử lý các nhánh cần suy luận liên file như Flow Ingredients và Veo API một ảnh, timeline 4/6/8 giây, blueprint và khẩu hình. Review diff tích hợp và xử lý các ca regression chưa rõ nguyên nhân. |
| **Gemini 4 Neon Medium** | Sub-agent triển khai | Thực hiện các phần đã được agent chính chốt, như prompt ảnh, `softenGlassSkinDirective`, tích hợp skill vào storyboard, critic và QA theo từng đợt. Nhận phạm vi file và tiêu chí nghiệm thu cụ thể. |
| **Gemini 4 Hydrogen Medium** | Executor và hỗ trợ kiểm thử | Thực hiện các việc đã phân công, truy vết caller, chuẩn bị fixture, kiểm thử logic thuần, chạy TypeScript và build, tổng hợp kết quả. Chuyển lỗi liên nhiều luồng về agent chính để xử lý. |

- Cấu hình Orchestrator đã chốt là **Gemini 4 Neon High làm planner** và **Gemini 4 Hydrogen Medium làm executor**. Dùng **Gemini 4 Neon Medium cho lượt triển khai riêng** với phạm vi file và tiêu chí nghiệm thu đã chốt.
- Chỉ chạy song song các phần độc lập. Mỗi file có một agent chịu trách nhiệm sửa tại một thời điểm. Nếu hai phần cùng chạm một file, agent chính sắp thứ tự tích hợp. Giao đúng trích đoạn plan và tiêu chí nghiệm thu để giảm lượng context phải đọc lại.
- Agent chính chịu trách nhiệm review diff, tổng hợp kết quả kiểm thử và báo cáo khi xong từng đợt. Phạm vi chung là **P0 → P1 → P2.1**. Sau nghiệm thu P2.1, dừng và báo cáo. **P2.2–P2.3 chờ prompt hậu kỳ riêng.** Giữ thay đổi local và chỉ commit, push hoặc deploy sau khi chủ dự án duyệt rõ ràng.

## 2. Bằng chứng và giới hạn suy luận

File review Tà Xùa dài 24,08 giây, 512 × 910. Bản lưu gần nhất có MP4 khi khảo sát là campaign #16, Brief #18, ref-41@v1, 3 Look, ngoài trời, expressive_anti_ai, dài khoảng 19,2 giây, 1080 × 1920. Cảnh váy trắng khác hậu cảnh. Dùng file review làm ví dụ thị giác và Brief #18 làm ví dụ truy vết workflow. Chưa xác minh chính xác prompt render file review. Không gán timestamp của bản này cho bản kia.

| Mốc file review | Quan sát | Cách xử lý và tiêu chí xem lại |
|---|---|---|
| 0–4s, đặc biệt 1,25–2,75s | Vừa đi vừa đưa tay lên vùng mũ, tóc và quay nhìn máy. Túi có quán tính khá tốt | Giữ nhịp bước và tua túi. Thử một lượt chỉ đi rồi dừng. Nếu muốn khoe mũ, đặt thành chủ đích riêng |
| 5,5–8,5s | Cười lộ răng khá giống nhau khi thả váy, đưa tay ra sau, đổi góc đầu | Quan sát khoảnh khắc nét cười dịu và điểm nhìn thay đổi theo váy. Không ép đếm lần chớp mắt |
| 9,75–11,25s | Tay, chân và ánh mắt liên tiếp đổi pose | Giữ một việc chính, tay còn lại được nghỉ |
| 17–18,5s | Các mẫu khung hình gần trùng đoạn 7,35–8,52s theo đúng thứ tự | Đánh dấu khả năng dùng lại footage ở bước dựng, chỉ tính lỗi diễn xuất gốc một lần |
| 20–21,6s | Chân đưa chéo rồi thu về, hông và thân phản ứng ít | Phân biệt chạm mũi chân tạo dáng với đổi chân trụ. Chưa đủ bằng chứng kết luận trượt chân |
| Da, bóng, hậu cảnh | Da có cảm giác đều. Bản review độ phân giải thấp | So ảnh nguồn, clip gốc và bản xuất cùng thời điểm trước khi gán lỗi cho makeup, model hay grading |

Chưa đủ căn cứ để đưa thừa ngón, mặt biến dạng, nền dán hoặc trang phục biến hình thành lỗi đã xác nhận của mẫu này. Chuyển cảnh chồng hình cần kiểm tra trên timeline dựng. Tránh thêm nhiễu, rung máy, khuyết điểm da hoặc động tác vô thức ngẫu nhiên để che lỗi.

### Nguyên nhân cần xử lý trong repo

- `src/lib/ai/expression-choreography-bank.ts` chứa cả cue “lip corners lift first” và hướng dẫn tránh mô tả đó. Cụm này xuất hiện trong Brief #18. Rà nội dung từng mục, cách ghép và phần format cuối.
- `src/app/api/products/lookbook/route.ts` có schema mô tả 4 giây, chỉ dẫn môi khép và quy tắc cho phép cười mở. Brief mẫu dùng 8 giây. POST và PATCH có khối tạo riêng. Thống nhất nguồn thời lượng và luật khẩu hình.
- `src/lib/ai/veo-prompt-builder.ts` có thể ghép lại micro-actions, biểu cảm và beat khi timeline đã đủ. Template ref-40 có nhánh trả về sớm. Kiểm tra cả hai đường.
- `src/lib/lookbook-prompt.ts` có helper softenGlassSkinDirective thay một số mô tả da bằng tông ấm light-medium. Đối chiếu với tông sáng hồng và preset thật của Xu. Chỉ làm dịu chỉ dẫn độ bóng, tránh tự đổi sắc da.
- Storyboard Fidelity 99,66/100 của Brief #18 đo độ bám blueprint. Một phần actionBeats được gán từ template trong quá trình chuẩn hóa. Cần kiểm tra cả nội dung prompt xuất thực tế.
- `src/lib/ai/auto-director.ts` đã chọn cửa sổ dựng bằng Vision. Có thể dùng lại kết quả phù hợp để tránh phân tích clip hai lần.

## 3. Kiến trúc và hợp đồng dữ liệu

Luồng chuẩn đi từ thông tin đã duyệt → kế hoạch hành động → prompt ảnh → keyframe thực tế → đối chiếu trạng thái đầu → prompt video cuối → QA clip → dựng → kiểm tra bản xuất. Với Ingredients-to-Video, dùng vai trò từng ảnh tham chiếu và trạng thái mở cảnh dự kiến. Không giả định có First Frame cố định.

### 3.1. Thứ tự giải quyết xung đột

1. Bảo vệ dữ liệu và các gate hiện hành, quy tắc crop, tham chiếu, quyền sử dụng, nhánh thoại và an toàn.
2. Dữ kiện đã duyệt gồm danh tính, thiết kế sản phẩm, màu, chiều dài, phụ kiện, tóc, makeup, nails, ảnh nguồn và trạng thái tiếp xúc thực tế. Nếu ảnh sai sản phẩm hoặc mâu thuẫn với hành động bắt buộc, báo cần sửa ảnh hoặc đổi hành động.
3. Ý đồ người dùng, deliveryMode, speakingMode, ASMR, loại đầu vào, bố cục và các beat bắt buộc của template. Khi hai yêu cầu cứng xung đột, đưa ra lựa chọn cụ thể và giữ bản đã duyệt.
4. Kế hoạch hành động và vật lý theo cảnh. Sau đó mới đến biểu cảm trang trí, cử chỉ phụ, chuyển động máy và beat tùy chọn. Bỏ cue phụ đầu tiên khi quá tải.
5. Phân biệt nội dung người dùng nhập với phần hệ thống thêm. Không âm thầm sửa nội dung thủ công. Cảnh do hệ thống sinh có thể chuẩn hóa trước khi hiển thị lần đầu. Mọi sửa đổi sau duyệt cần xem trước và áp dụng rõ ràng.

### 3.2. Mô hình đề xuất

**Schema sinh dữ liệu** — Cho phép thiếu `motionPlan` và mọi trường con trong Zod dùng cho `generateObject`. Tránh `.int()`, `.min()` và `.max()` cứng trên mốc giây và mảng phases. Giữ mỗi mô tả khoảng một câu, mặc định 2–3 pha khi phù hợp. Sau khi parse, chuẩn hóa bằng TypeScript và giữ đủ pha, thời lượng và mốc bắt buộc của blueprint.

**Ghi đồng thời** — Dùng schema DB hiện tại. Kiểm tra phiên bản ngay trong lệnh ghi có điều kiện, ưu tiên so `updatedAt` với snapshot đã đọc. Nếu dùng fingerprint thì server phải kiểm tra và ghi trong cùng thao tác nguyên tử. Nếu phiên bản lệch, trả 409 và giữ bản nháp. Áp dụng cho các đường ghi đè mảng cảnh và asset liên quan. T14 và T23 cần thử cả hai tab sửa cùng cảnh và hai lần ghi khác cảnh trong cùng mảng JSONB.

Mở rộng kiểu tại `src/types/agent.ts`, kiểm tra ánh xạ JSONB tại `src/db/schema.ts`, Zod route, autosave, repair, tải lại và import/export. Tận dụng `VideoBriefScene` và `SceneAsset` hiện có. Tên trường mới dưới đây là đề xuất, tái sử dụng trường tương đương nếu có.

```ts
type MotionPlanV4 = {
  version: 4
  intent: string
  primaryAction: string
  startingPose: string
  startEvidence: "planned" | "image_qa" | "user_confirmed" | "unknown"
  gazeTarget?: string
  expressionTrigger?: string
  expressionRelease?: string
  weightTransfer?: string
  secondaryMotion?: string[]
  settleState: string
  cameraBehavior?: string
  phases: Array<{ startSec: number, endSec: number, action: string }>
}

type RealismFinding = {
  code: string
  severity: "error" | "warning" | "info"
  evidence: string
  suggestionVi: string
  source: "plan" | "image" | "prompt" | "clip" | "edit"
  startSec?: number
  endSec?: number
  confidence?: "low" | "medium" | "high"
}
```

- `VideoBriefScene.motionPlan?` lưu kế hoạch. Giữ trường cũ như actionDescription, expressionAndGaze, microActions, imagePrompt, veoVideoPrompt và actionBeats để UI hiện có dùng được. Sinh chúng từ cùng kế hoạch. Tránh ghép lại toàn bộ chuỗi ở nhiều nơi.
- Phân biệt thời lượng clip nguồn, thời lượng giữ lại khi dựng và mốc thành phẩm. Phases tính theo giây của clip nguồn. Chuẩn hóa số hữu hạn, thứ tự, biên thời gian, không chồng lấn, kết thúc đúng clip. Dùng số thập phân hợp lệ. Trường LLM cho phép thiếu, parse mềm rồi chuẩn hóa bằng TypeScript.
- Dùng `SceneAsset.qaReport` cho QA ảnh với nhóm realism tùy chọn. `SceneAsset.motionQa?` lưu phiên bản rubric, định danh phiên bản clip, thời lượng, trạng thái, findings và cửa sổ đề xuất. Báo cáo bản dựng thuộc bản xuất tương ứng. Không trộn timestamp clip với timestamp final.
- Khóa hiệu lực bằng phiên bản nội dung hoặc fingerprint gồm brief, scene, asset/version, đầu vào liên quan và phiên bản rubric. Thay ảnh làm mất hiệu lực bằng chứng tư thế cũ. Thay clip làm mất hiệu lực Motion QA và trim cũ. Đổi prompt sau render chỉ đánh dấu lệch phiên bản, không xóa clip. Bỏ kết quả trả về muộn nếu nội dung đã thay.
- Cảnh cũ thiếu V4 mở được, giữ prompt và media hiện tại. Chỉ tạo V4 cho cảnh mới hoặc khi người dùng chọn tạo lại hợp lệ. Không backfill hàng loạt. Nếu không đủ dữ liệu, trả về trạng thái chưa đánh giá. Không bắt buộc migration khi JSONB đáp ứng đủ.
- Ghi JSONB theo hàng đợi tuần tự từng brief hoặc cập nhật nguyên tử có kiểm tra phiên bản. Chặn ghi đè từ tab khác bằng điều kiện version/updatedAt và tải lại khi xung đột. Dùng danh sách số cảnh đang xử lý. Retry cùng đầu vào không nhân đôi dữ liệu.

## 4. P0 — Thay đổi cách viết và ghép prompt

### P0.1. Skill dùng chung

Tạo `src/lib/ai/skills/human-realism.skill.ts` dạng hàm thuần, không phụ thuộc DB, secrets hay SDK server. Đầu vào gồm stage, category, sceneRole, inputMode, deliveryMode, speakingMode, framing, môi trường, template, actingMode, clipSec và motionPlan. Chỉ trả các quy tắc liên quan cho bước đang chạy. Dùng cùng logic giữa client và server.

| Hành động | Mô tả cần sinh khi thấy trong khung | Tránh |
|---|---|---|
| Đi, dừng | Chân trụ chịu lực, gối và hông đáp ứng, thân đi theo, phụ kiện lắng sau | Hai chân trượt cùng lúc, thêm nảy người quá mức |
| Đổi trọng tâm | Xác định điểm tựa, chân được giải phóng và trạng thái ổn định | Ép cả hai chân di chuyển khi đang đứng |
| Xoay khoe dáng | Hướng nhìn có lý do, bàn chân cho phép xoay, vải trễ nhẹ rồi rủ | Vặn thân trong khi khóa cứng chân và hông |
| Ngồi | Trọng tâm hạ, ghế chịu lực, vải tạo nếp tại điểm tiếp xúc | Sinh động tác chân ngoài khung cận mặt |
| Cầm, vuốt, chỉnh đồ | Tiếp cận → tiếp xúc → vật liệu phản ứng → thả, giữ đúng tay | Tay đi xuyên đồ, đổi tay giữ túi vô cớ |
| Giày | Điểm tì phù hợp kiểu đế, gót và nền. Với cận giày chỉ mô tả phần nhìn thấy | Áp bước sneaker cho giày cao gót |
| Gương mặt | Điểm nhìn → phản ứng phù hợp → thư giãn nếu còn thời gian | Lập lịch co cơ, ép chớp mắt, mặc định kết bằng cười |
| Môi trường | Ánh sáng có hướng, bóng tiếp xúc, gió hợp cảnh và hướng tương đối thống nhất | Gió mạnh trong phòng kín, khóa độ sáng từng pixel khi quay đầu |

### P0.2. Thư viện hành động và biểu cảm

Sửa `UNIFIED_EXPRESSION_BANK`, `UNIFIED_ACTION_BANK`, `assignCampaignChoreographyPlan` và `formatAssignedChoreographyPromptBlock` trong `src/lib/ai/expression-choreography-bank.ts`. Rà cả chuỗi fallback và ví dụ trong `src/lib/ai/skills/veo-prompt-craft.skill.ts`.

1. Gắn ngữ cảnh cho cue theo mục đích, framing, tư thế đầu, tay đang bận, vật dụng có thật, loại trang phục và phong cách. Chọn hành động theo sản phẩm trước rồi chọn phản ứng phù hợp. Loại hành động cần đạo cụ không tồn tại.
2. Cho phép trạng thái nghỉ, không cười, tập trung quan sát, hài lòng nhẹ, cười thoáng, editorial, vui nhộn hoặc giao tiếp. Tránh yêu cầu mọi Look phải diễn 2–3 biểu cảm. Chu môi, wink, phồng má, nhún vai chỉ xuất hiện khi concept hỗ trợ.
3. So sánh chuỗi hành động, hướng nhìn và cách kết cảnh với cảnh liền kề. Ưu tiên biến thể có lý do. Cho phép lặp có chủ đích ở match cut, choreography và template_clone. Khi không còn lựa chọn hợp lý, dùng hành động đơn giản.
4. Giữ kết quả ổn định khi mở lại, copy hoặc gửi Extension. Không bốc lại cue khi render UI. Chuẩn hóa trước khi lưu và kiểm thử với đầu vào cố định.

**Ngân sách thử nghiệm** cho cảnh đời thường gồm một hành động chính ở 4/6/8 giây, tối đa 1 hành động phụ chủ động ở 4–6 giây và 2 ở 8 giây. Chớp mắt, tóc, tua túi và phản ứng cơ học không tính thành hành động độc lập. Đây là cảnh báo mềm. Dance, intro bundle và template bắt buộc nhiều nhịp cần ngoại lệ có lý do.

### P0.3. Storyboard và các đường tái tạo

| Nơi sửa | Việc cần làm |
|---|---|
| `src/lib/ai/creative-director.ts` | Dùng chung quy tắc tại generateStructuredVideoBrief, recompileScenePrompts và repairBriefIssues. Sửa schema description, system prompt và ví dụ cũ cùng lúc |
| `src/app/api/products/[id]/brief/route.ts`, `scene-recompile/route.ts` và `repair/route.ts` bên dưới brief | Kiểm tra serialize, lưu và trả về trường V4. Sửa một cảnh giữ đúng các cảnh còn lại và mọi override |
| `src/app/api/products/lookbook/route.ts` | Dùng một hàm chuẩn hóa chung POST/PATCH. Tính clipSec từ blueprint. Gỡ xung đột 4s/8s, môi khép/cười, camera động/tĩnh. Rà cả trường hợp thiếu scene do model |
| `src/lib/lookbook-blueprints.ts` | Giữ thứ tự Look, số cảnh, framing, beat và bốn hard gate. Với beat mềm, mô tả các pha của một việc. Chấm đúng dữ liệu được dùng, tránh điền beat mẫu để che lệch nội dung |
| `src/lib/video/beat-choreography.ts` | Tách nhịp cắt khỏi việc gán động tác. Chỉ yêu cầu pose trúng beat khi template hoặc concept cần |
| Dashboard, Campaign Autopilot, Studio | Truy đường gọi thực tế tới các route trên, bảo đảm không tồn tại nhánh tạo mới bỏ qua V4 |

**Quy tắc theo template**

- ref-39 Paper-Doll giữ trục cơ thể, khoảng cách, match cut và nhịp đổi Look. Có thể thay nét mặt nhẹ, tránh xoay hoặc di chuyển máy làm vỡ điểm nối.
- ref-40 Doorway dùng `buildRef40IngredientsVeoPrompt`, giữ thứ tự và vai trò Ingredients, nhịp bước vào, dừng và điểm kết. Cập nhật cả đường raw đã đủ điều kiện trả về sớm. Tránh ép từ khóa First Frame vào nhánh Ingredients.
- ref-41 POV Try-On giữ beat bắt buộc, cho phép pha chuẩn bị, khoe đồ và ổn định gắn với một ý định. Khi bắt buộc nhiều pose, bỏ bớt cử chỉ trang trí. Giữ đúng chế độ indoor, outdoor locked hoặc dynamic travel.
- Intro arm_bundle có tay ôm đồ, 0 móc. Rack_touch dùng giá A-frame. Không giao tay đang giữ đồ nhiệm vụ vuốt tóc. Giữ bare_face và override hợp lệ của mỗi cảnh.

#### Hợp đồng thời lượng và beat phải kiểm thử trước khi sửa builder

Đọc giá trị runtime từ blueprint và scene. Bảng dưới là baseline của repo khi rà soát, dùng cho fixture. Không sao chép bảng thành nguồn cấu hình thứ hai.

| Cảnh | recommendedClipSec | durationSec khi tạo | Hành vi cần giữ |
|---|---:|---:|---|
| Intro mọi template | 4 | 1,8 | Dùng nhánh intro riêng, kể cả trong campaign ref-40 |
| ref-39 | 4 | 3,5 | axis_hold → micro_pose → axis_reset. Đọc được bản cũ 1,4 giây |
| ref-40 Look | 6 | 6 | Blueprint targetLookSec là 5,5. Prompt Ingredients hiện kết thúc hành động ở 5,5. Dành 0,5 giây còn lại cho đà ra khỏi khung, không tự sinh pose mới |
| ref-41 | 8 | 7,85 | chic_stance 0–2,8 → turn_360_hair_flip 2,8–5,6 → step_in_detail 5,6–8 |

Giữ đúng beat bắt buộc cho cả hai actingMode. Với ref-41, chủ đích chung là trình diễn dáng trước, dáng sau và chi tiết. Pha xoay 180–360° và tiến gần là thành phần bắt buộc của blueprint hiện hành. Không để HR03/HR09 xóa bước tiến hoặc ép dừng trước beat-drop. Loại cử chỉ không liên quan như nhún vai hoặc chạm má chen giữa các beat. Với ref-40 phải có pha ra khỏi khung. Ngân sách hành động chỉ giới hạn phần tự thêm. Ba ví dụ P0.6 dùng để thử chuyển động đơn lẻ, không thay thế toàn bộ timeline template.

Giữ nguyên điều kiện PASS nghiêm ngặt >98,00, bốn hard gate và UNSCORABLE. Test cả 98,00, thiếu beat map khi đã có BGM và ref-40 có chênh lệch 6/5,5. So kết quả trước/sau trên cùng fixture. Nếu phát hiện lệch có sẵn, báo riêng, không thay ngưỡng hoặc ghi lại thời lượng cũ để ép PASS. Nếu cần nới beat cho một biến thể mới, lập đề xuất blueprint có version riêng ngoài đợt này.

### P0.4. Ảnh nguồn sẵn sàng chuyển động

**Yêu cầu đã chốt cho `softenGlassSkinDirective`** — Giữ tông da sáng hồng tự nhiên của Xu và màu makeup đã chọn. Bỏ cụm `light-medium` khỏi các mô tả thay thế do helper sinh ra. Giảm hiệu ứng bóng kiểu glass skin, giữ sắc độ da và kết cấu tự nhiên, gồm lỗ chân lông và chi tiết bề mặt da phù hợp với cỡ khung hình. Kiểm tra prompt cuối ở cả `lookbook-prompt.ts` và `video-producer.ts` để phát hiện chỗ còn áp tông da khác. Giữ các thay đổi local đang có về kết cấu da và đường nét cơ thể.

Chỉnh `generateMasterTryOnImage`, `generateSceneAngleImage` trong `src/lib/ai/video-producer.ts`, `buildLookbookFlowImagePrompt`, `softenGlassSkinDirective` trong `src/lib/lookbook-prompt.ts`, cùng getTryOnPromptCraftSkill và luồng copy ảnh thủ công. Kiểm tra đầu ra thực tế đi tới Cloudflare, Gemini fallback, Flow/Whisk, QA fix và Extension.

- Master Review ưu tiên nhìn rõ form và sản phẩm. Keyframe từng cảnh mô tả duy nhất trạng thái mở, chân trụ, vị trí tay, hướng nhìn, điểm tiếp xúc và khoảng trống để chuyển động. Look 1 khóa phòng/ánh sáng, mỗi Look có tư thế riêng. Chỉ định vật thể thật và phần nhìn thấy.
- Bảo toàn cấu trúc xương, tỷ lệ, tông da Xu, makeup, tóc và nails đã chọn. Dùng filterCleanMakeupPresets và getKocDefaultNailPresetId. Preset có chủ đích được ưu tiên hơn DNA mặt mộc. Không thêm tàn nhang, mụn, đổi tuổi hay màu da.
- Giữ nguồn sáng, màu môi trường và tương quan độ nét. Cho phép bóng dưới mũ, tóc, cằm và cổ đổi theo hướng mặt. Giữ tiếp xúc giày với nền và phối cảnh đúng. Chỉ yêu cầu chi tiết da phù hợp cỡ ảnh.
- Giữ crop 0–1000 đã chuẩn hóa EXIF và được duyệt. Thiếu crop hợp lệ thì dừng trước Flow, Angle và QA. Giữ thứ tự ảnh Lookbook 0 mặt, 1 toàn thân, 2 outfit đã crop, 3 Look 1 Room Anchor khi có. Giữ cách tạo anchor đầu tiên hiện hành.
- Người dùng upload ảnh ngoài có thể khác ảnh kế hoạch. Dùng bằng chứng từ QA ảnh hoặc xác nhận thủ công. Khi thiếu thông tin, ghi chưa xác minh và viết hướng dẫn tiếp nối tư thế đang có. Không tự đoán trái/phải.

**Ví dụ prompt ảnh cho váy trắng**

```text
Preserve Xu's facial proportions, complexion and selected makeup.
She stands with both boots grounded, one hand lightly holding
the outer edge of the skirt, looking down at the fabric.
The other arm rests naturally. Keep the full hem and boots visible.
Daylight casts a soft shadow from the hat brim across her forehead.
Retain natural tonal variation around the cheeks and under the eyes.
```

Đây là phần chỉ dẫn bổ sung theo cảnh. Ghép với khóa outfit và tham chiếu đã duyệt đúng một lần.

### P0.5. Biên dịch prompt cuối

Tại `src/lib/ai/veo-prompt-builder.ts`, kiểm tra buildFullVeoScenePrompt, nhánh tự tổng hợp timeline khi thiếu, raw có timeline, nhánh ref-40 và phần audio. Đối chiếu `src/components/StudioClient.tsx`, `browser-extension/`, `src/app/api/producer/veo/route.ts` và startVeo3SceneRender. Kiểm tra mọi fallback dùng scene.veoVideoPrompt trực tiếp.

1. Chọn snapshot hiệu lực của scene, inputMode, reference, preset, clipSec, deliveryMode, speakingMode và ASMR. Resolve một lần cho mọi đường xuất tương đương.
2. Ghép theo thứ tự continuity → tư thế mở → hành động và phản ứng → camera, môi trường → audio. Có thể giữ header cũ nếu caller đang dựa vào header. Giữ nguyên chuỗi Product Lock, styling quan trọng, Voice DNA và thoại.
3. Nếu timeline đã có cue, bỏ phần hệ thống nhắc lại cùng ý. Không tự nối toàn bộ bank. Nếu thiếu timeline, tạo từ motionPlan và thời lượng nguồn. Khi biên dịch lại cùng snapshot, đầu ra ổn định và không lồng thêm section.
4. `visual_music_only` cho phép cười tự nhiên, cấm thoại, hát, lip-sync giả và BGM trong clip. `voiceover_broll` giữ môi khép thư giãn theo quy tắc hiện hành, loại cue hé miệng mâu thuẫn. `veo_lip_sync` giữ chest-up, 18–24 từ thuần Việt mục tiêu, trần 26, [VOICE DNA LOCK — XU], đúng lời, 1.0x và Cut. Không chèn biểu cảm cản phát âm. Chỉ inject một nhánh ASMR đang dùng.
5. Camera locked giữ nguyên điểm nhìn. Dynamic travel chọn một chuyển động máy hỗ trợ hành động, hạn chế pan, zoom và xoay đồng thời. Camera cố định vẫn là lựa chọn hợp lệ cho cảnh ngoài trời. Loại chỉ dẫn handheld chung khi locked.
6. Kiểm tra mâu thuẫn ở chuỗi cuối, gồm phần hệ thống thêm sau timeline. Preview hiển thị đúng nội dung sẽ copy. So sánh API, Copy Pro và Extension trên cùng đầu vào. Nếu adapter cần khác định dạng, ghi rõ khác biệt và xác minh nội dung tương đương.

**Kiểm soát độ dài** — Đo số ký tự, số từ và token thực tế nếu SDK có usage cho từng nhánh trước/sau. P0 không thêm lần gọi AI. Đặt cảnh báo khi prompt dài hơn baseline cùng cảnh trên 15% để rà cue thừa. Đây là ngưỡng thử nghiệm. Cắt ví dụ, danh sách lựa chọn, cue lặp trước. Không cắt cụt chuỗi khóa hay lời thoại. Giữ prompt Ingredients gọn theo thiết kế hiện tại.

#### Tách đường xuất theo dữ liệu đầu vào thực tế

- Xác định inputMode theo nơi nhận và bộ ảnh thực tế trước khi vào nhánh trả về sớm. Flow ref-40 Look dùng Ingredient 1 = outfit đã crop hợp lệ, Ingredient 2 = mặt KOC. Đây là thứ tự riêng của video Ingredients. Thứ tự 0–3 tại P0.4 dành cho tạo ảnh Lookbook. Kiểm tra cả payload và nhãn hướng dẫn ở Extension. Nếu không đủ ảnh, hiển thị rõ ảnh nào còn thiếu.
- API startVeo3SceneRender hiện gửi một image từ sourceImageUrl, aspectRatio và personGeneration. Khi gửi một ảnh, dùng nhánh First Frame tương ứng, không nhắc tới Ingredient 2. Nếu ảnh đã đứng giữa khung, tránh chỉ đạo bước vào từ cửa ở giây 0. Khi không thể giữ beat bắt buộc, báo cần keyframe khác hoặc chọn Flow Ingredients. Giữ đường thao tác cũ cho dữ liệu legacy.
- Hàm tổng hợp timeline hiện có kiểu 4 | 8. Bổ sung xử lý 6 giây cho đường First Frame khi cần, rà mọi chỗ suy ra clipSec, tránh làm tròn 6 thành 8. Cấu hình API hiện chưa truyền thời lượng. Kiểm tra SDK/model thực tế trước khi truyền tham số. Với Flow hiển thị thời lượng cần chọn. Đo lại thời lượng sau render/upload, báo lệch, dùng số đo thật cho QA/trim. Không suy ra độ dài file từ prompt.
- Kiểm tra xem từng đường có thực sự đi qua builder, kể cả fallback khi thiếu product/koc và ref-40 raw. Dùng chung hàm chuẩn hóa trước khi định dạng theo nơi nhận. So chuỗi khi inputMode giống nhau, so ý đồ, khóa và diễn biến khả thi khi khác nhau. Không thay đổi giao thức Extension nếu payload hiện tại đã đủ.

### P0.6. Ba ví dụ đối chiếu

Các đoạn sau chỉ minh họa phần chuyển động. Chỉ dùng khi khớp tư thế đã xác minh. Không đưa tên địa điểm, boots hay chiếc mũ vào quy tắc toàn app.

**Look 1** — Thay chuỗi đi bộ, chạm mũ, vuốt tóc và xoay người bằng một bước có điểm dừng.

```text
Continue the step already in progress. She watches the path as
her leading boot meets the grass. Her knee yields slightly as her
weight moves over that foot. She comes to a comfortable stop.
The shoulder bag follows her movement and its fringe settles last.
```

**Look 2** — Thay cười liên tục, nhún vai và đổi nét mặt theo nhạc bằng hành động khoe độ rủ.

```text
She releases the skirt edge and watches the fabric fall back
against her legs. She briefly meets the camera with a small smile.
The smile softens as she settles into a relaxed stance.
```

**Look 3** — Thay nhún vai, gật cằm, chạm má và lắc hông bằng một lần đổi trọng tâm.

```text
With both boots grounded, she shifts her weight onto one leg.
Her supporting knee softens, her hips follow and her shoulders
settle naturally. Her arms rest loosely as she looks past the camera.
```

Nếu ảnh đầu đang nhấc chân, mô tả hạ chân tiếp đất trước khi chuyển lực. Nếu khuôn hình chỉ thấy nửa thân trên, dùng phản ứng vai và thân phù hợp. Không đòi model mở rộng khung hình.

**Nghiệm thu P0** — Cả ba ví dụ qua builder giữ đúng ý, không tái xuất hiện cue thừa. Không còn xung đột khẩu hình hoặc thời lượng trong fixture. Tạo, tạo lại, repair, copy, Extension và API dùng cùng luật. So sánh prompt cuối trước/sau từng nhánh. Ghi nhận chi phí thực tế và phần cần kiểm tra bằng video.

## 5. P1 — Phát hiện, giải thích và sửa trước render

### P1.1. Critic cục bộ

Tạo `src/lib/ai/skills/human-realism-critic.skill.ts`. Tích hợp bên cạnh `script-critic.skill.ts` và scoreLookbookStoryboard. Chạy trên kế hoạch có cấu trúc, prompt ảnh và prompt video đã biên dịch, đối chiếu các cảnh liền kề. Phân biệt câu phủ định, ví dụ, thoại trích dẫn và cue thực thi. Nếu chỉ khớp từ khóa mơ hồ thì cảnh báo mức thấp.

| Mã | Điều kiện kích hoạt | Hành động |
|---|---|---|
| HR01 | Ép giữ nụ cười suốt clip dù thay đổi hoạt động | Đề xuất thời điểm thư giãn |
| HR02 | Cùng khoảng thời gian yêu cầu khép môi và cười lộ răng, hé môi hoặc nói | Sửa phần hệ thống theo mode, báo lỗi nếu còn xung đột |
| HR03 | Số việc chủ động vượt ngân sách sau khi loại phản ứng tự nhiên | Đề xuất bỏ việc phụ ít liên quan nhất |
| HR04 | Trạng thái đầu trái với ảnh đã xác minh, ví dụ tay đang ôm đồ lại vẫy | Chọn sửa ảnh hay chuyển động. Khi chưa xác minh chỉ báo thiếu dữ kiện |
| HR05 | Bước hoặc đổi chân trụ thấy rõ mà thiếu điểm tựa hoặc chuyển lực | Bổ sung quan hệ chân, hông và thân. Miễn cận mặt |
| HR06 | Hai cảnh kề có cùng chuỗi nhìn, nghiêng đầu, cười và kết | Đề xuất biến thể hợp ý đồ, miễn lặp chủ đích |
| HR07 | Lập lịch điều khiển từng nhóm cơ mặt hoặc chớp mắt | Dùng nguyên nhân của phản ứng |
| HR08 | Camera locked đồng thời bị yêu cầu di chuyển, hoặc máy và người quá phức tạp | Gỡ xung đột cứng, cảnh báo mật độ |
| HR09 | Liên tục đổi pose, thiếu điểm kết | Đề xuất nhịp ổn định, miễn cut-on-action có chủ đích |
| HR10 | Khóa cứng biểu cảm, vị trí nếp vải, từng sợi tóc | Giữ nhận diện và thiết kế, cho phép phản ứng vật liệu |
| HR11 | Một tay thực hiện hai nhiệm vụ bất khả thi đồng thời | Giữ thao tác chính, chỉ rõ tay còn tự do |
| HR12 | Timeline vượt clip, tốc độ ghi trái nhau hoặc trái khóa thoại | Chuẩn hóa mốc và tốc độ theo dữ kiện đã duyệt |

**Cách tính điểm đề xuất** — Tư thế mở 15, vật lý 20, biểu cảm 15, hướng nhìn 10, mật độ hành động 15, quán tính 10, môi trường 5, camera 5, nhất quán 5. Gán mỗi phát hiện một nhóm chính. Cùng nguyên nhân chỉ tính một lần. Nhóm đạt nhận 100% trọng số, cảnh báo nhận 50%, lỗi nhận 0%. Info không trừ điểm. Tính 100 × tổng điểm đạt / tổng trọng số đã đánh giá. Loại tiêu chí không áp dụng và hiện số tiêu chí còn thiếu. Nếu thiếu prompt, thời lượng hoặc chưa đánh giá được phần lớn trọng số áp dụng, hiện “Chưa đủ dữ liệu”. Hiển thị lỗi cứng độc lập với điểm.

Ánh xạ mặc định HR04 → tư thế, HR05 → vật lý, HR01/07 → biểu cảm, HR06 → hướng nhìn khi lặp điểm nhìn, HR03/09/11 → mật độ, HR10 → quán tính khi khóa vải hoặc tóc, HR08 → camera, HR02/12 → nhất quán. Bổ sung kiểm tra riêng cho thiếu điểm nhìn, quán tính hoặc môi trường khi có bằng chứng cụ thể. Không cộng điểm chỉ vì prompt chứa chữ “natural”. Ngưỡng ban đầu ≥90 tốt, 75–89 cần xem, dưới 75 ưu tiên sửa. Hiệu chỉnh sau A/B, không tự đặt gate chặn xuất dựa trên điểm thử nghiệm.

**Cách ánh xạ để chấm nhất quán** — Mỗi nhóm lấy mức nặng nhất trong các lỗi độc lập thuộc nhóm đó. HR06 lặp nét mặt chỉ tính vào biểu cảm, lặp hướng nhìn tính vào ánh mắt. HR10 khóa nét mặt tính vào biểu cảm. Với ánh mắt, quán tính và môi trường, bổ sung GAZE, INERTIA, LIGHT như mã phụ khi có mâu thuẫn quan sát được. Tính đủ dữ liệu khi trọng số đã đánh giá lớn hơn 50% tổng trọng số áp dụng. Tách tiêu chí khuất hoặc chưa biết khỏi tiêu chí ngoài phạm vi. Không có trọng số áp dụng thì hiện chưa đủ dữ liệu. So ngưỡng trên điểm chưa làm tròn, từ 75 đến dưới 90 thuộc nhóm cần xem. Ví dụ 100 trọng số áp dụng, 20 điểm vật lý cảnh báo, 5 điểm nhất quán lỗi, các nhóm khác đạt thì tổng là 85 và vẫn phải hiện lỗi cứng.

### P1.2. Image QA và Motion Readiness

Mở rộng `src/lib/ai/skills/qa-defect-rubric.skill.ts`, evaluateTryOnFidelity, route tryon và angle. Gộp vào lượt Vision hiện có. Giữ nguyên cách tính Product Fidelity, KOC Identity và ngưỡng sửa hiện hành. Bổ sung kết quả riêng cho độ tự nhiên và khả năng bắt đầu chuyển động.

- Đánh giá sắc độ da, ánh sáng và nền, tiếp xúc chân, tư thế khả thi, biểu cảm, tương tác tay-vật và độ khớp với chuyển động đầu. Mỗi mục có trạng thái đạt, nghi ngờ, lỗi, khuất hoặc không áp dụng. Chỉ nêu bằng chứng nhìn thấy.
- Trả tư thế quan sát được, hướng nhìn, vị trí tay và chân thấy rõ. Nếu boots khuất, không xác nhận cả hai chạm đất. QA ảnh tĩnh chỉ đánh giá tư thế ban đầu.
- Cập nhật fixPrompt và fullFixedPrompt cả Lookbook lẫn Review. Dùng vai trò ảnh tham chiếu theo quy ước hiện có, giữ outfit, hair, makeup, nails và nhận diện. Không trừ identity vì preset đậm. Nếu chỉ sai hành động, đề xuất sửa motion riêng.
- Khi trường mới thiếu hoặc Vision timeout, vẫn hiển thị QA cũ hợp lệ. Không tạo điểm giả. Cho retry thủ công từng cảnh.

### P1.3. Giao diện và thao tác sửa

Tích hợp trong `src/components/StudioClient.tsx` và `src/components/LookbookStudioPanels.tsx` theo đúng nhánh UI. Dùng tiếng Việt ngắn gọn.

1. Bước 02 hiển thị “Độ tự nhiên của prompt” cạnh điểm hiện có. Cho mở từng cảnh để xem câu gây lỗi, lý do, gợi ý và preview prompt cuối. Cập nhật khi người dùng sửa, không gọi AI theo từng phím.
2. Bước 03 hiển thị tình trạng ảnh sẵn sàng cho video. Ví dụ “Ảnh đang nhấc chân phải. Hãy hạ chân trước khi chuyển trọng tâm.” Cho chọn sửa chỉ dẫn hoặc tạo lại ảnh theo workflow hiện hành.
3. Nút “Xem bản sửa” tạo diff. “Áp dụng” chỉ cập nhật đúng cảnh được chọn. “Hủy” giữ nguyên. Sửa cục bộ chỉ dùng quy tắc xác định được. Nếu cần AI, dùng route recompile/repair hiện có theo yêu cầu và ghi rõ trước khi chạy.
4. Không tự tạo lại toàn storyboard đang có media. Giữ checkLookbookRegenerateBlocked, HTTP 409, trạng thái khóa UI và các gate. Khi không được phép sửa bản đã duyệt, cung cấp gợi ý copy riêng. Không gắn prompt mới thành nguồn sinh clip cũ.

**Bảo vệ dữ liệu khi xem trước** — Các route brief/repair và brief/scene-recompile hiện ghi scenes vào DB. Không gọi chế độ ghi để tạo diff. Dùng helper thuần cho sửa local, hoặc thêm tùy chọn previewOnly vào route khi cần AI, mặc định giữ hành vi caller cũ. Preview không ghi brief, không sinh media hay kích hoạt Social. Áp dụng đúng bản đã xem, không gọi model lần hai. Server kiểm tra lại quyền, briefId thuộc productId, sceneNumber, phiên bản và trạng thái asset ngay lúc lưu. Chỉ merge trường đã chọn. Nếu xung đột phiên bản, trả 409 và giữ bản nháp để đối chiếu. Kiểm tra khi người dùng nhập prompt thủ công sau khi đã có motionPlan, đánh dấu kế hoạch cần đối chiếu, không dùng kế hoạch cũ để ghi đè lời nhập.

**Nghiệm thu P1** — Mỗi HR01–12 có mẫu dương và mẫu âm. Kiểm tra phủ định, hai pha khác thời gian, shot cận, dance, intro, thoại và cố ý lặp. Lưu/mở lại, hủy, retry, hai tab, lỗi mạng và HTML 504 đều cho trạng thái đúng. Chạy critic nhiều lần cho kết quả giống nhau và không thêm token.

## 6. P2 — QA clip nguồn trong đợt này, hậu kỳ giao riêng

### P2.1. Agent 04e Video Motion QA

Đề xuất module `src/lib/ai/video-motion-qa.ts` và route `src/app/api/producer/motion-qa/route.ts`. Tái sử dụng logic đọc media, chọn key/model, timeout và validation trong Auto-Director. Nút “Kiểm tra chuyển động” ở Bước 04 chạy theo yêu cầu cho clip đã upload hoặc render. Hỗ trợ một cảnh và batch có giới hạn. Mặc định tắt, không có vòng lặp nền.

1. Client gửi briefId, sceneNumber và phiên bản clip. Server xác nhận scene thuộc brief và đọc URL từ asset hợp lệ. Giới hạn loại file, kích thước, thời lượng theo khả năng hiện có. Không biến route thành trình tải URL tùy ý.
2. Đọc clip cùng kế hoạch, trạng thái đầu, framing, loại hành động và chế độ thoại. Yêu cầu Vision chỉ rõ khoảng thời gian, bằng chứng và mức chắc chắn. Khi thiếu khung hình nhìn rõ, trả chưa đánh giá được. Không yêu cầu model xác định xác suất video AI.
3. Kiểm tra giữ biểu cảm, mật độ pose, chuyển lực, trượt chân so với mặt nền có tính chuyển động máy, tương tác tay, quán tính, trôi mặt, biến dạng đồ, nền và nhấp nháy. Với thoại kiểm tra riêng khẩu hình và điểm cắt câu. Phân biệt lỗi kéo dài với khung bị che, motion blur và chuyển cảnh.
4. Chuẩn hóa khoảng thời gian về [0, durationSec], loại khoảng rỗng hoặc đảo ngược, gộp phát hiện trùng cùng nguyên nhân. Dùng thời gian đo được từ media. Không suy ra timestamp chính xác tới từng frame từ Vision lấy mẫu thưa.
5. Trả trạng thái complete, partial, unavailable hoặc stale, danh sách phát hiện, lý do, phương án sửa và phiên bản đầu vào. Chỉ lưu kết quả phù hợp clip hiện tại. Kết quả lỗi không xóa báo cáo hợp lệ trước đó. Có thể tái sử dụng helper đọc media và Vision dùng chung để triển khai bước này độc lập với Agent 06.
6. UI hiển thị “Xem đoạn” và “Copy prompt sửa”. Đề xuất prompt sửa được kiểm tra lại ở P1. Mọi tích hợp cửa sổ trim, áp dụng trim và ánh xạ sang timeline dựng thuộc P2.2.
7. Mỗi lỗi nguồn đã xác nhận có thể tạo ví dụ ẩn danh gồm loại cảnh, hành động, cue gây nghi ngờ, dấu hiệu, hướng sửa, kết quả A/B và mức tin cậy. Chỉ đưa ví dụ đã kiểm chứng vào bank sau review. Không tự học từ mọi nhận xét hoặc lưu media cá nhân trong repo.

**Nghiệm thu P2.1** — Bấm mốc xem đúng clip nguồn, báo cáo mất hiệu lực khi thay clip, copy được gợi ý đã qua critic và xử lý được lỗi Vision. Có thể nghiệm thu bằng clip có sẵn, không cần chỉnh cấu hình dựng hoặc xuất lại MP4.

**Ví dụ quy trách nhiệm** — Sai tư thế từ frame đầu → kiểm tra ảnh. Frame đầu đúng nhưng chân trượt giữa clip → kiểm tra motion và model. Clip nguồn ổn nhưng bản cuối có bước nhảy → kiểm tra trim, speed và transition. Nếu chưa phân biệt được, hiện “Cần đối chiếu clip nguồn”.

### P2.2. Agent 06 chọn cửa sổ dựng · Chờ prompt riêng

Sửa `src/lib/ai/auto-director.ts`, `src/app/api/producer/auto-director/route.ts`, `src/components/VideoStitcher.tsx`, `src/components/VisualEditorStudio.tsx` và các helper timeline hiện có khi cần.

- Dùng lại Motion QA hợp lệ. Nếu đã đủ dữ kiện chọn đoạn thì bỏ lần Vision lặp. Khi chưa có báo cáo, giữ lựa chọn Quick hoặc Vision hiện hành. Không gọi thêm Motion QA âm thầm.
- Ưu tiên đoạn liên tục giữ được hành động chính, sản phẩm rõ, biểu cảm có diễn biến, chân tiếp đất và nhịp kết hợp lý. Giảm ưu tiên đoạn có lỗi chắc chắn. Không tự nối hai đoạn rời làm nhảy tư thế. Nếu thiếu đoạn tốt, hiển thị cần xem lại.
- Giữ beat bắt buộc, sync, thứ tự Look, intro, tốc độ 1.0x và Cut của cảnh nói. Không cắt giữa câu, không freeze vào lời nhỏ. Giữ guard xfade ở 1080p từ 5 cảnh và giới hạn compositing hiện có.
- Ánh xạ clip → final theo trim, tốc độ, đoạn lặp và overlap thực tế. Với tốc độ hằng, tFinal = startFinal + (tSource − trimIn) / speed trong phần được giữ. Nếu có speed ramp, freeze hoặc montage, dùng mapping từng đoạn của pipeline. Một mốc nguồn có thể có nhiều vị trí trong bản dựng.
- Preview và xuất dùng chung buildEffectiveRenderParams. Giữ logo sau chuyển cảnh, watermark, clean_no_text, cache hit/miss, màu và các preset cũ. Không bật mặc định glow, rung máy hay tăng tốc để che lỗi.

**Đường video cắt sẵn tại tab 4.3** — Cho phép phân tích local trên file người dùng chọn hoặc bản xuất đang xem, kể cả khi chưa lưu R2. Tab này có thể thiếu scene nguồn và mapping. Báo timestamp theo file đang xem, chỉ ra bằng chứng thiếu, không gắn lỗi vào SC-xx theo thứ tự phỏng đoán. Không tự gửi file local lên server, không gọi route lưu final hoặc ghi đè finalMp4Url để chạy QA. Với nhiều bản xuất cùng brief, dùng fingerprint từng file. Báo cáo local mặc định thuộc phiên xem, chỉ lưu metadata khi có chỗ lưu phù hợp và được yêu cầu.

### P2.3. Kiểm tra footage lặp và bản dựng · Chờ prompt riêng

1. Ưu tiên so ID clip và phần giao nhau của khoảng nguồn sau trim. Đánh dấu lặp chủ đích nếu có cấu hình loop, replay hoặc montage phù hợp. Không tự suy ra chủ đích chỉ vì trùng ở cuối.
2. Với video dựng sẵn, đề xuất kiểm tra local tùy chọn. Lấy mẫu khởi điểm 4 fps, thu nhỏ ảnh, so chuỗi khung theo thứ tự bằng perceptual hash hoặc độ sai khác ảnh xám. Xét cả vùng người và toàn khung, hạn chế ảnh hưởng logo, chữ, nền tĩnh. Thử cửa sổ khoảng 1 giây, cho phép thay đổi tốc độ nhỏ. Hiệu chỉnh bằng fixture dương/âm trước khi chọn ngưỡng.
3. Bỏ qua flash, fade và overlap có chủ đích. Cùng nền hay một pose gần giống chưa đủ để kết luận lặp. Hiển thị hai khoảng thời gian để người dùng đối chiếu. Không tự xóa đoạn. Hỗ trợ hủy, giải phóng object URL và bộ nhớ. Nếu CORS hoặc codec chặn đọc, trả trạng thái rõ ràng.
**Nghiệm thu P2.2–P2.3** — Trim không phá thoại và không ghi đè chỉnh tay. Phát hiện được cặp đoạn váy trắng khi có file mẫu hoặc fixture tương đương. Phân biệt cảnh cùng nền khác chuyển động, loop chủ đích, transition và clip có tốc độ khác. Lỗi Vision vẫn cho dựng Quick.

## 7. Chi phí, hiệu năng và an toàn vận hành

| Thành phần | Ngân sách, giới hạn và dự phòng |
|---|---|
| P0 | Không tăng số lần gọi AI cho cùng thao tác. Theo dõi token vì độ dài context có thể thay đổi |
| P1 critic | TypeScript cục bộ. Image QA gộp lượt có sẵn, đo phần token tăng thêm |
| P2 | Vision chỉ theo yêu cầu. Cache theo nội dung và phiên bản, retry phần thất bại. Quick và so trùng local không dùng token |
| Vercel Hobby | Giữ trần 60s. Với runWithModelFallback đặt maxRetries 0, mỗi model ≤18s và tổng ≤45s. Với multi-clip Vision đặt ngân sách cứng ≤28s gồm tải, chuẩn bị và phân tích. Truyền abortSignal tới SDK, hủy request còn chạy khi hết hạn |
| Dự phòng | Auto-Director xử lý 502/503/504 phía server và client bằng skipVision: true một lần, tránh đệ quy. Motion QA riêng báo chưa hoàn tất và cho thử lại. Không giả lập kết quả Vision bằng Quick |
| Client | Đọc res.text() và parse JSON an toàn, lỗi tiếng Việt, thoát loading trong finally. Tách trạng thái từng cảnh, chống double-click và kết quả cũ |
| Lưu trữ | Tôn trọng R2 guard, bảo vệ media dùng chung, không tự upload thêm bản sao. Không đổi nhà cung cấp hay model ID trong phạm vi này |

Nếu chạm FFmpeg, kiểm tra mã trả về mọi exec, giữ amix normalize=0, cache remote no-store/CORS và fallback media download, logo cố định sau transition. Tuân thủ đầy đủ các ràng buộc trong AGENTS.md.

## 8. Ví dụ áp dụng ngoài Tà Xùa

| Tình huống | Cue dễ gây lỗi | Hướng thay thế |
|---|---|---|
| Review blazer nói trực tiếp | Vừa xoay toàn thân vừa nói, vuốt tóc và nháy mắt | Chest-up, nói đúng câu, đưa tay chỉ một đường may khi nhắc tới, nét mặt theo ý câu |
| B-roll chất vải | Cười nhìn máy khi camera chỉ thấy tay | Ngón cái và ngón trỏ giữ mép vải, kéo nhẹ rồi thả, quan sát vải trở về form |
| Giày cao gót | Gót nhấc khi đang chịu toàn bộ trọng lượng | Chuyển lực sang chân trụ trước, nghiêng bàn chân còn lại vừa đủ thấy cạnh giày |
| Paper-Doll indoor | Máy đi vòng và người bước lệch trục | Giữ trục và camera, đổi phân bố trọng lượng nhẹ sau điểm match cut |
| Váy ngồi sofa | Váy đứng yên khi ngồi xuống | Gối gập, đệm nhận lực, vải xếp nhẹ trên đùi, tay nghỉ sau khi chỉnh |
| Outdoor có gió | Tóc, cỏ, váy bay theo ba hướng cố định khác nhau | Một nguồn gió hợp cảnh, mỗi vật liệu phản ứng theo trọng lượng |

## 9. A/B đánh giá hiệu quả thật

**Thiết kế thử nghiệm**

1. Chọn tối thiểu bốn nhóm gồm Lookbook outdoor ba outfit, indoor match cut, review có thoại và footwear. Bổ sung ref-40 khi chạy thử Ingredients. Dùng tài sản được phép, tách khỏi campaign đang xuất bản.
2. A là prompt hiện tại, B là V4. Đợt kiểm tra motion giữ cùng ảnh đầu hoặc Ingredients, model, thời lượng, tỷ lệ, độ phân giải, camera, seed nếu công cụ cho phép và cấu hình xuất. Đợt kiểm tra ảnh chỉ đổi prompt ảnh. Đợt kiểm tra dựng dùng cùng clip nguồn. Không trộn ba biến trong cùng một phép so sánh.
3. Nếu ngân sách cho phép, tạo ít nhất hai lần mỗi phương án để quan sát biến thiên. Khi chỉ có một lượt, ghi kết quả thăm dò. Lưu prompt cuối đã gửi, không dựa riêng trên storyboard.
4. Xáo thứ tự A/B, xem tốc độ 1× trước, sau đó xem chậm và soi mốc nghi ngờ. Chấm 1–5 cho biểu cảm, trọng tâm, nhịp hành động, tương tác, đồng nhất ánh sáng và độ rõ sản phẩm. Ghi N/A cho tiêu chí ngoài khung. Ghi riêng lỗi danh tính, sai đồ, sai lời, mất chi tiết và lỗi chuyển cảnh.
5. Ngưỡng pilot đề xuất để mở rộng mặc định là B được ưu tiên ở ít nhất 3/4 nhóm chính, không phát sinh lỗi cứng mới về danh tính, sản phẩm, thoại hoặc crop. Nếu hòa, thiếu mẫu hoặc một nhánh kém đi, giữ thử nghiệm cho nhánh đó, điều chỉnh và thử lại. Không dùng vài clip để suy ra tỷ lệ thành công toàn hệ thống.

**Mẫu biên bản** — Mã fixture · phiên bản prompt · model và cài đặt · ảnh/clip nguồn · A/B · mốc nguồn/final · quan sát · điểm theo tiêu chí · lỗi cứng · quyết định · phần cần thử lại. Giữ các bản có dữ liệu riêng ở local.

## 10. Regression test và Definition of Done

**Chạy kiểm thử** — Dùng một script TypeScript cho các ca logic thuần, gồm skill, builder, critic và `scoreLookbookStoryboard`. Nếu dùng `tsx`, cố định phiên bản trong dự án và chạy bằng `npx.cmd tsx`. Các ca API, giao diện, HTML 504 và hai tab lưu đồng thời kiểm tra riêng trên dev server. Báo trạng thái từng ca và ghi rõ ca cần render thật.

Tại thời điểm khảo sát package.json chưa có script test riêng. Dùng hạ tầng hiện có nếu được bổ sung. Ưu tiên fixture nhỏ và test thuần cho các lỗi cụ thể, tránh thêm framework lớn. Mỗi ca ghi đạt, lỗi hoặc chưa chạy kèm lý do và bằng chứng.

| ID | Đầu vào hoặc thao tác | Kỳ vọng |
|---|---|---|
| T01 | Campaign cũ thiếu motionPlan, trường null và cảnh sửa tay | Mở, copy, tải lại được. Không tự ghi DB khi xem |
| T02 | Lookbook 2–3, 4, 5–6 Look, cả hai actingMode | Đúng template đã chọn, beat, thứ tự outfit, số cảnh và guard hiện hành |
| T03 | Intro arm_bundle và rack_touch, bật/tắt khi được phép | Đúng tay, đạo cụ, bare_face. Asset tồn tại chặn regenerate với 409 và UI khóa |
| T04 | Ref-40 Ingredients raw và fallback | Đúng vai trò tham chiếu, không thêm boilerplate First Frame, vẫn kiểm tra V4 |
| T05 | Review dress, clothing, footwear, Autopilot | Đúng hành động theo loại hàng, giữ khóa sản phẩm và các góc hợp lý |
| T06 | visual_music_only cười lộ răng, voiceover_broll, talking head | Đúng khẩu hình theo mode, 0 BGM bên trong Veo, không lẫn nhánh ASMR |
| T07 | Lip-sync 18, 24, 27 từ, viết tắt, khung toàn thân | Giữ validator cũ, cảnh báo đúng câu lỗi, Voice DNA, 1.0x và Cut |
| T08 | Timeline 4/6/8s, số thập phân, thiếu beat, raw đã đủ | Mốc hợp lệ, không lặp cue, không nhầm thời lượng dựng |
| T09 | Flow, Copy Pro, Extension, API, repair, recompile | So nội dung cuối cùng theo snapshot và inputMode, không đổi câu người dùng hay nhân đôi lock |
| T10 | Collage chưa duyệt crop, EXIF xoay, Look 1 anchor | Chặn raw sai, đúng crop và thứ tự ref trên mọi đường |
| T11 | Makeup đậm, tóc riêng, nail legacy và bare_face | QA giữ đúng danh tính và preset, không rò marker, sửa ảnh giữ override |
| T12 | Locked indoor, locked outdoor và dynamic travel | Không mâu thuẫn máy, ánh sáng hoặc chèn đồ nội thất vào cảnh ngoài trời |
| T13 | HR01–12, mỗi mã một ca lỗi và một ca hợp lệ | Có evidence, đúng severity, không phạt phủ định, tránh tính trùng |
| T14 | QA và sửa hai scene, hai tab, request trả về muộn, retry | Không mất QA/prompt khác, không ghi nhầm clip, không kẹt loading |
| T15 | Vision thiếu trường, 429, HTML 504, lỗi 502/503, hết giờ | Thông báo sạch, retry có giới hạn, Quick dùng được, không tạo điểm giả |
| T16 | Thay ảnh, clip, trim, speed hoặc model QA | Cache vô hiệu đúng phạm vi, mốc nguồn/final khớp, không xóa media |
| T17 | Dùng lại đoạn, cùng nền khác pose, flash, loop | Hiện cặp thời gian nghi trùng, loại ngoại lệ có chủ đích |
| T18 | Xuất thường, Proxy, Batch, 1080p ≥5 cảnh, thoại và logo | Cùng snapshot, guard xfade, đồng bộ âm thanh, logo và cache nhất quán |
| T19 | Hủy sửa, áp dụng một cảnh, mở lại, thay đổi prompt sau render | Giữ dữ liệu thủ công, phân biệt phiên bản prompt và clip |
| T20 | Đo số lượt API, token và thời gian trên cùng fixture | P0 không tăng lượt, P1 critic local, P2 chạy khi yêu cầu, không có vòng lặp nền |
| T21 | Ref-40 cùng Look gửi Flow hai Ingredients và API một ảnh, có Intro | Đúng vai trò ảnh và beat theo mode, không tham chiếu ảnh vắng, Intro dùng 4s. Không ép bước vào nếu đã ở giữa |
| T22 | Ref-41 bắt buộc xoay rồi tiến, ref-39 legacy 1,4s, ref-40 6/5,5s, điểm 98,00 | Không phạt nhầm beat bắt buộc, không thay PASS/FAIL/UNSCORABLE ngoài ý muốn |
| T23 | Preview AI rồi hủy, áp dụng, đổi asset giữa preview và lưu | Hủy giữ nguyên DB, áp dụng đúng diff một lần, chặn bản stale và không kích hoạt Social |
| T24 | Tab 4.3, file local chưa upload và bản final khác thời lượng cùng brief | Báo đúng mốc từng file, không tự ghi R2, không gán nhầm scene |
| T25 | Thiếu bằng chứng, toàn N/A, điểm 89,5 và ví dụ 85 có lỗi cứng | Đúng mẫu số, dải điểm và cảnh báo độc lập |

Phân bổ tối thiểu theo đợt. P0 chạy T01–T12, T19–T22 cho phần liên quan. P1 thêm T13–T15, T23, T25. P2.1 chạy T14–T16 và T20 cho phần clip nguồn. Đợt hậu kỳ mới chạy T16 cho mốc bản dựng, T17, T18 và T24, sau đó hồi quy toàn bộ T01–T25. Nếu test cần mạng hoặc model thật, ghi riêng kết quả mô phỏng và trạng thái kiểm chứng thực tế.

Sau mỗi đợt chạy riêng từng lệnh trong Windows PowerShell 5.1 và kiểm tra exit code.

```powershell
git diff --check
npx.cmd tsc --noEmit
npm.cmd run build
git status --short
```

Kiểm thử qua UI thực tế cho các đường đã thay đổi, gồm tải lại và thao tác lỗi. Không chạy mù git add . hoặc commit/push khi chưa được chủ dự án duyệt. Cập nhật AGENTS.md khi triển khai thật có thay đổi kiến trúc, mô tả đúng nhánh và giới hạn đã kiểm chứng.

### Review sau triển khai P0–P2.1 và ca kiểm thử lại

| Mã | Lỗi cần sửa và hướng xử lý | Ca kiểm thử lại |
|---|---|---|
| R01 | Motion QA và Angle đọc lại asset rồi ghi cả `sceneAssets` theo ID. Dùng cập nhật JSONB nguyên tử theo cảnh hoặc ghi có điều kiện theo snapshot. Khi xung đột, đọc lại và merge đúng trường với retry giới hạn hoặc trả `409`. Kiểm tra phiên bản media đã đem đi QA và đánh dấu stale cả ở kết quả trả về. | Chồng thời điểm lưu của hai request ở hai cảnh. Thay ảnh hoặc clip trong lúc Vision chạy. Xác nhận dữ liệu ở cảnh khác còn nguyên và báo cáo cũ không xuất hiện như kết quả của media mới. |
| R02 | `scenePatch` kiểm fingerprint trước khi ghi theo ID. Bắt buộc token phiên bản, kiểm tra product/brief/scene, khóa asset lúc áp dụng và ghi có điều kiện ở DB. Giới hạn trường được merge. Rà các đường ghi cả `scenes` gồm autosave, repair và recompile. Khi `409`, giữ bản sửa đang xem. | Hai tab lưu cùng cảnh, lưu khác cảnh, tab cũ autosave sau tab mới và duyệt media sau khi mở preview. Xác nhận ghi đúng cảnh hoặc trả xung đột và giữ bản nháp. |
| R03 | Angle và Try-on ưu tiên truyền `startingPose` vào `plannedOpeningMotion`. Truyền riêng tư thế, hành động mở timeline và khung hình liên quan. QA chỉ xác nhận điểm tiếp xúc nhìn thấy. | Ảnh đứng giữa khung trong khi prompt mở cảnh yêu cầu bước từ ngoài khung vào. Ảnh cận che chân. Kiểm tra cả hai đường Angle và Try-on, gồm trạng thái khuất và chưa xác minh. |
| R04 | Builder trả sớm prompt có header đã biên dịch trước bước chọn Ingredients hoặc First Frame. Giữ đầu ra ổn định khi biên dịch lại cùng cấu hình. Khi thay input mode, delivery mode, thời lượng hoặc preset, biên dịch lại theo snapshot mới và bảo toàn nội dung nhập tay. | Dùng lại prompt đã biên dịch với cùng cấu hình, rồi đổi từng tham số. Kiểm tra ref-40 theo hai chiều Ingredients và First Frame. So payload thực tế qua Copy, Extension và Veo API. |
| R05 | Motion QA cần phân biệt cache quan sát clip với gợi ý phụ thuộc prompt và QA ảnh. Dùng một deadline chung cho tải, chuẩn bị và Vision theo ngân sách multi-clip của plan. Giới hạn byte trong khi đọc stream khi thiếu `Content-Length`. Đánh dấu timestamp ước lượng khi chưa đo được thời lượng. | Tải chậm, batch hết ngân sách, stream thiếu `Content-Length` và vượt giới hạn, clip chưa đo thời lượng, đổi prompt hoặc QA ảnh nhưng giữ nguyên clip. Xác nhận trạng thái trả về, tuổi của gợi ý và ngân sách thực tế. |

Chạy lại ba script P0/P1/P2.1 cùng `npx.cmd tsc --noEmit`, `npm.cmd run build` và `git diff --check`. Với R01–R02, dùng hai request có thể chồng thời điểm lưu qua API hoặc dev server. Báo riêng kết quả logic, API/UI và ca còn cần render thật. Dùng tiến trình `tsx` mới cho mỗi lần chạy script. Nếu môi trường chạy lỗi ở `os.userInfo()` trước khi nạp script, ghi rõ lỗi runner và chạy lại trong terminal của Antigravity hoặc dùng runner TypeScript cục bộ tương đương. Dừng và báo cáo sau P2.1. Hậu kỳ P2.2–P2.3 chờ prompt riêng. Giữ thay đổi local và chỉ commit hoặc push sau khi chủ dự án duyệt.

### Ba lỗi còn lại sau vòng sửa R01–R05

Vòng rà soát đã xác nhận 28/28 nhóm regression local, TypeScript, production build và `git diff --check` đều đạt. Các ca dưới đây là điều kiện nghiệm thu bổ sung trước khi chốt P2.1.

| Mã | Phát hiện và yêu cầu sửa | Ca kiểm thử nghiệm thu |
|---|---|---|
| R02 | Scene PATCH đọc khóa từ `videoAssets`, rồi ghi `videoBriefs` có điều kiện trên snapshot `scenes`. Hai thao tác vẫn có thể xen kẽ với duyệt media. Bảo đảm thao tác lưu và thao tác khóa media phối hợp nguyên tử hoặc được tuần tự hóa ở DB, giữ kiểm tra phiên bản và trả `409` khi khóa đã có hiệu lực. | Trên DB hiện tại với campaign kiểm thử riêng, dùng điểm đồng bộ có kiểm soát cho request lưu đọc trạng thái chưa khóa rồi tạm dừng trước khi ghi. Cho request duyệt ảnh hoàn tất, sau đó tiếp tục request lưu. Kiểm tra trả `409`, prompt trong DB giữ bản trước khi lưu và UI giữ bản nháp. Chạy lại ca hai tab sửa cùng cảnh và khác cảnh. |
| R04 | Ref-40 Ingredients sửa tay có nhánh trả nguyên prompt cũ khi thấy `Ingredient 1`, và nhánh chuyển nội dung sửa tay sang Ingredients giới hạn 260 ký tự. Biên dịch lại phần hệ thống theo cấu hình hiện tại, giữ trọn chỉ dẫn thủ công và bảo toàn thứ tự vai trò Ingredients. | Dùng prompt thủ công dài hơn 260 ký tự có câu nhận biết ở cuối. Đổi thời lượng hoặc preset rồi kiểm tra phần hệ thống đã cập nhật và câu cuối còn nguyên. Thử cả hai chiều Ingredients ↔ First Frame. Đối chiếu đầu ra ở các đường Copy, Extension và Veo API. |
| R05 | Motion QA trả trạng thái và gợi ý cập nhật theo từng cảnh trong `results`. Studio hiện đọc `videoAsset` và `staleScenes`, nên có thể báo hoàn tất cho cảnh chưa chấm hoặc bỏ qua gợi ý chỉ nằm trong `results`. Hiển thị kết quả từng cảnh theo phản hồi hiện tại và giữ đúng trạng thái stale của báo cáo cũ. | Trong một batch, mô phỏng một cảnh hoàn tất, một cảnh hết ngân sách và một cảnh đổi clip trong lúc chấm. Kiểm tra UI báo đúng từng cảnh. Sau đó đổi prompt, giữ clip và chạy lại từ cache. Xác nhận UI hiển thị gợi ý phù hợp từ `results` mà không gọi lại Vision. |

Sau khi sửa, chạy lại regression P0/P1/P2.1, TypeScript, production build và `git diff --check`. Chạy ca cạnh tranh R01–R02 trên DB hiện tại với campaign kiểm thử riêng. Ghi kết quả từng ca API/UI và các lượt render thật còn thiếu. Dừng và báo cáo sau P2.1. P2.2–P2.3 về hậu kỳ chờ prompt riêng. Giữ thay đổi local, chỉ commit hoặc push khi chủ dự án duyệt.

### Kiểm thử bổ sung trước khi chốt P2.1

Vòng rà soát lại đã xác nhận 29/29 nhóm regression local, TypeScript, production build và `git diff --check` đều đạt. R02 đã đưa khóa media và điều kiện ghi brief vào cùng câu SQL. Hai lỗi dưới đây và kết quả chạy tích hợp R01–R02 trên DB hiện tại với campaign kiểm thử riêng còn cần xử lý trước nghiệm thu.

| Mã | Phát hiện và yêu cầu sửa | Ca kiểm thử nghiệm thu |
|---|---|---|
| R04 | Khi người dùng nối ghi chú trực tiếp vào cuối prompt ref-40 Ingredients đã copy, bước tách nội dung thủ công giữ lại cả timeline và audio của prompt cũ. Biên dịch lại phần do hệ thống sinh từ cấu hình mới và giữ trọn ghi chú của người dùng. | Tạo prompt Ingredients 8 giây, nối trực tiếp ghi chú có dấu nhận biết sau audio, không dùng marker, rồi biên dịch lại ở 4 giây. Xác nhận ghi chú còn nguyên, chỉ còn timeline 4 giây, mốc `7.2–8.0s` biến mất và audio xuất hiện một lần. Giữ các ca marker hiện có, nội dung dài hơn 260 ký tự và đổi Ingredients ↔ First Frame. |
| R05 | Hai request QA cùng brief có thể chụp cùng state cũ. Phản hồi về muộn ghi lại toàn bộ override và khôi phục báo cáo cũ của cảnh vừa được cập nhật bởi request khác. Ghép kết quả vào state mới nhất, chỉ cập nhật những cảnh thuộc phản hồi hiện tại và bảo vệ kết quả mới hơn trước phản hồi cũ. | Khởi tạo báo cáo cũ ở hai cảnh. Gửi hai request riêng, cho cảnh 2 trả về trước rồi cảnh 1 về sau. Kiểm tra cả hai báo cáo mới còn trên UI. Đảo thứ tự trả về và lặp lại. Thử thêm cảnh đã đổi clip hoặc nhận báo cáo mới hơn trước khi phản hồi cũ về. Giữ ca batch hỗn hợp và gợi ý từ cache. |

Chạy `scripts/test-r01-r02-concurrency.ts` qua dev server dùng **DB hiện tại (local và production dùng chung DB)**, theo xác nhận của chủ dự án. Xác minh script và dev server dùng cùng DB. Tạo campaign kiểm thử riêng cho mỗi lượt. Giới hạn mọi thao tác ghi và dọn dẹp theo ID fixture do chính lượt chạy tạo. Báo kết quả từng ca ghi chồng R01–R02, gồm thay media giữa lượt QA và duyệt ảnh trong khoảng giữa lần đọc và lần ghi prompt. Chạy lại ba script regression, TypeScript, production build và `git diff --check`. Dừng và báo cáo ở P2.1. Hậu kỳ P2.2–P2.3 chờ prompt riêng. Giữ thay đổi local và chỉ commit hoặc push khi chủ dự án duyệt.

### Các lỗi cần sửa trước nghiệm thu P2.2–P2.3

Vòng rà soát hậu kỳ chạy đạt 39/39 nhóm regression local và `git diff --check`. TypeScript và production build dừng ở lỗi JSX của panel Montage. Các test đọc source hoặc dựng dữ liệu trong bộ nhớ cần bổ sung bằng chứng qua UI và xuất MP4 thật.

| Mã | Lỗi và hướng sửa | Ca kiểm thử nghiệm thu |
|---|---|---|
| HK01 | Khối JSX Montage trong `VisualEditorStudio.tsx` bị thiếu, làm phần cảnh báo lip-sync rơi vào biểu thức `className`. Khôi phục khối Bật/Tắt và điều kiện hiển thị theo workflow hiện hành. | TypeScript và production build thành công. Mở panel Montage, bật/tắt, thử cả brief có và không có cảnh Veo nói. Xác nhận cảnh báo bật đúng điều kiện. |
| HK02 | Preview Auto-Director có revision N+1 và UI dùng nó làm `expectedRevision` khi lưu vào DB đang ở N. UI cũng áp cấu hình trước khi biết PATCH thành công. Giữ revision gốc của preview, ghi có điều kiện và chỉ áp cấu hình sau khi server xác nhận. Bảo vệ trim chỉnh tay mới phát sinh khi preview đang mở. | Mở preview tại N, áp dụng một lần thành công lên đúng N+1. Hủy preview giữ dữ liệu hiện tại. Thử chỉnh trim sau khi mở preview, lưu từ tab khác và lỗi PATCH. Xác nhận bản chỉnh được giữ, xung đột hiển thị rõ và UI không báo đã áp dụng trước khi lưu thành công. |
| HK03 | Timeline QA dùng tốc độ trung bình để ánh xạ speed curve và tự dựng snapshot từ state. Khi thiếu thời lượng, panel mặc định 8 giây. Dùng cấu hình render hiệu lực và thời lượng đo được hoặc có nguồn rõ ràng. Ánh xạ theo từng đoạn tốc độ, trim, transition hiệu lực và loop. Đánh dấu mốc ước lượng khi thiếu dữ liệu. | Clip nguồn 4 giây với hai nửa chạy 0,5× và 2× phải ánh xạ mốc nguồn 2,0 giây sang mốc final 4,0 giây và có tổng thời lượng 5,0 giây. Kiểm tra cả chiều nghịch, transition theo điểm nối và guard 1080p từ 5 cảnh. Đối chiếu với MP4 thật và ghi sai lệch theo frame. |
| HK04 | Lượt quét file A đã bị hủy vẫn có thể ghi report, progress hoặc tắt loading của lượt quét B. Chỉ nhận kết quả từ request còn hiệu lực. Ràng buộc report và thao tác tua vào đúng file nguồn, bản xuất hoặc lần chọn file đang hiển thị. | Mở file A và quét, đổi sang B, chạy quét B và cho A trả về muộn. Xác nhận progress và report của B được giữ. Thử hủy, file local chưa upload, đổi sang bản xuất khác thời lượng và bấm xem cả hai mốc nghi lặp trên đúng video. |

**Xuất MP4 nghiệm thu** — Dùng fixture hoặc campaign kiểm thử với media sẵn có. Hoàn tất các ca T16–T18 và T24 qua trình duyệt, gồm **Xuất thường, Proxy 360p và Batch REN05**. Kiểm tra file thực tế mở được, số cảnh và mốc cắt khớp preset, cảnh Veo nói giữ 1.0x và Cut, âm thanh còn đồng bộ, logo đứng yên qua transition và 1080p từ 5 cảnh áp đúng guard. Với ca phát hiện footage lặp, xem trực tiếp cả hai đoạn được báo. Báo nguồn thời lượng, cấu hình và mốc thực đo. Tách kết quả fixture khỏi kết quả trên file đã xuất. Lưu MP4 test local và ghi đường dẫn trong báo cáo.

Sau khi sửa, chạy lại regression P0–P2.3 theo phạm vi áp dụng, TypeScript, production build và `git diff --check`. Báo file thay đổi, kết quả từng mã HK01–HK04, tình trạng từng đường xuất và mọi ca chưa kiểm chứng. Giữ thay đổi local. Chỉ commit hoặc push khi chủ dự án duyệt.

### Kiểm tra lại HK03 và bằng chứng T18/T24

Lượt rà soát sau HK01–HK04 đạt 43/43 nhóm regression local, TypeScript, production build và `git diff --check`. Hai file MP4 tìm được đều giải mã đủ 211 khung hình, có track âm thanh, 24 fps và dài khoảng 8,792 giây. File 9:16 là 720×1280, chưa xác định được nút xuất. File 4:5 là 720×900 và có tên biến thể `v_45`. Chưa có bằng chứng riêng cho Proxy, Batch hoàn tất 2/2 và ca 1080p từ 5 cảnh.

- **HK03 — Timeline QA khi bật Loop Ending và transition.** Panel QA tính overlap từ transition đã chọn. Pipeline dùng đường ghép Cut khi có Loop Ending hoặc một số hiệu ứng sau ghép. Chia sẻ quyết định ghép hiệu lực giữa panel và renderer, gồm guard theo chất lượng, số cảnh và cấu hình hiệu ứng. Fixture gồm hai clip 4 giây, Dissolve và Loop ×2 với seam crossfade bằng 0. Mapper hiện báo cảnh 2 ở 3,65 giây, tổng 15,30 giây. Với đường ghép Cut mà renderer chọn, mốc đúng là 4,00 giây và tổng 16,00 giây. Thêm regression và đối chiếu các mốc với MP4 thật. Giữ ca speed curve và transition theo điểm nối hiện có.
- **T18 — Ba đường xuất.** Xuất thường, Proxy 360p (REN01) và Batch REN05 trên cùng fixture. Lưu đầu ra local với tên phân biệt từng nút. Batch phải có đủ hai file 9:16 và 4:5 từ cùng lượt. Ghi đường dẫn, kích thước khung, fps, thời lượng và log hoặc ảnh UI cho từng đường. Xác nhận Proxy đúng 360p/15 fps. Chạy thêm ca xuất thường 1080p với ít nhất 5 cảnh để xác nhận guard xfade. Xem trực tiếp cảnh Veo nói để kiểm tra 1.0x + Cut và đồng bộ âm thanh. Dùng ca có transition để kiểm tra logo đứng yên.
- **T24 — File đang xem và hai mốc nghi lặp.** Quét file local chưa upload, rồi quét hoặc đổi sang bản xuất khác thời lượng trong cùng brief. Bấm cả hai mốc A/B và ghi mốc báo cáo, mốc tua và file đang phát. Chạy lại ca đổi từ A sang B giữa lượt quét. Kiểm tra nhận diện báo cáo theo đúng file, không gọi API lưu bản final hoặc upload R2 khi quét.

Chạy lại regression P0–P2.3, `npx.cmd tsc --noEmit`, `npm.cmd run build` và `git diff --check`. Báo riêng kết quả fixture, thao tác UI và MP4 đã đo. Giữ thay đổi local và chỉ commit hoặc push khi chủ dự án duyệt.

## 11. Phát hành, quay lui và báo cáo bàn giao

- Dùng version ở cấp cảnh để chọn logic phù hợp. Trong pilot, có cơ chế chọn V4 cho dữ liệu thử và quay về đường cũ khi phát hiện regression. Tránh thêm nhiều công tắc cho người dùng. Chỉ bật mặc định với campaign mới sau kiểm thử. Giữ khả năng đọc dữ liệu V4 khi tắt tính năng.
- Nếu P1 hoặc P2 lỗi, cho phép quay lại workflow đang hoạt động và giữ nguyên ảnh, clip, prompt đã duyệt. Không rollback bằng cách xóa hàng loạt JSONB hoặc media. Gỡ ràng buộc thử nghiệm nếu nó làm chặn luồng cũ.
- Sau mỗi đợt Antigravity nộp danh sách file và hàm đã sửa, ví dụ prompt trước/sau từ đường xuất thật, bảng test kèm lệnh và exit code, ảnh UI nếu có, tác động chi phí, phát hiện ngoài kế hoạch và cách quay lui. Ghi riêng các ca chưa chạy với nhà cung cấp thật.
- Chỉ đánh dấu hoàn thành kỹ thuật khi các kiểm tra bắt buộc của đợt đạt. Báo cáo hiệu quả hình ảnh và chuyển động riêng theo kết quả A/B. Nếu thiếu lượt render, ghi rõ “Chưa xác minh bằng video thực tế”.

**Thứ tự bàn giao cho Antigravity** — Làm ngay P0, P1 và P2.1 theo thứ tự. Chốt kết quả tạo prompt, QA ảnh, QA clip nguồn và phản hồi cho lần sinh sau, rồi dừng và báo cáo. Agent 06, trim, cắt ghép, kiểm tra đoạn lặp và QA bản dựng thuộc P2.2–P2.3 và sẽ được giao bằng prompt riêng.

Antigravity có thể bắt đầu P0 với yêu cầu về tông da đã chốt ở mục P0.4. Giữ thay đổi local và chỉ commit hoặc push sau khi chủ dự án duyệt.

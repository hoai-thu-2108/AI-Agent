import { NextResponse } from "next/server";
import { extractMakeupDirectiveFromImage } from "@/lib/ai/koc-dna";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      imageUrl?: string;
    };

    if (!body.imageUrl?.trim()) {
      return NextResponse.json(
        { error: "Cần upload ảnh mẫu Makeup trước khi AI trích xuất công thức." },
        { status: 400 }
      );
    }

    const englishDirective = await extractMakeupDirectiveFromImage({
      name: body.name?.trim() || "Makeup Preset",
      imageUrl: body.imageUrl.trim(),
    });

    return NextResponse.json({ englishDirective });
  } catch (error) {
    const isTimeout =
      error instanceof Error &&
      (error.name === "TimeoutError" ||
        error.name === "AbortError" ||
        /timeout|aborted/i.test(error.message));
    if (isTimeout) {
      return NextResponse.json(
        {
          error:
            "AI phản hồi quá chậm (quá 45 giây). Vui lòng thử bấm trích xuất lại sau vài giây.",
        },
        { status: 504 }
      );
    }
    const message =
      error instanceof Error
        ? error.message
        : "Trích xuất công thức Makeup thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

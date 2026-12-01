import { NextResponse } from "next/server";
import { extractKocCharacterDna } from "@/lib/ai/koc-dna";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      fullBodyImageUrl?: string;
      faceImageUrl?: string;
      styleNotes?: string;
    };

    if (!body.fullBodyImageUrl || !body.faceImageUrl) {
      return NextResponse.json(
        { error: "Cần upload cả ảnh toàn thân và ảnh chân dung KOC trước khi trích xuất DNA." },
        { status: 400 }
      );
    }

    const characterDna = await extractKocCharacterDna({
      name: body.name || "KOC Chính",
      fullBodyImageUrl: body.fullBodyImageUrl,
      faceImageUrl: body.faceImageUrl,
      styleNotes: body.styleNotes,
    });

    return NextResponse.json({ characterDna });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Trích xuất Character DNA thất bại.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}


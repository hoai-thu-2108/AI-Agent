import { NextResponse } from "next/server";
import { getStorageUsage } from "@/lib/storage";

export async function GET() {
  try {
    const usage = await getStorageUsage();
    return NextResponse.json({ usage });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Không thể kiểm tra dung lượng lưu trữ.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}


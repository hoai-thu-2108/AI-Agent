import { NextResponse } from "next/server";
import {
  derivePinToken,
  getConfiguredPin,
  PIN_COOKIE_NAME,
} from "@/lib/pin-auth";

export async function POST(request: Request) {
  try {
    const configuredPin = getConfiguredPin();
    if (!configuredPin) {
      return NextResponse.json({ ok: true, unlocked: true });
    }

    const body = (await request.json()) as { pin?: string };
    const submittedPin = (body.pin || "").trim();

    if (!submittedPin || submittedPin !== configuredPin) {
      return NextResponse.json(
        { error: "Mã PIN không đúng. Vui lòng thử lại." },
        { status: 401 }
      );
    }

    const token = await derivePinToken(configuredPin);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(PIN_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30, // 30 days
    });
    return response;
  } catch {
    return NextResponse.json(
      { error: "Không thể xác thực mã PIN." },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(PIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}


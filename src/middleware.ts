import { NextResponse, type NextRequest } from "next/server";
import {
  derivePinToken,
  getConfiguredPin,
  PIN_COOKIE_NAME,
} from "@/lib/pin-auth";

const PUBLIC_PREFIXES = [
  "/login",
  "/api/auth/pin",
  "/_next",
  "/favicon.ico",
  "/uploads",
];

export async function middleware(request: NextRequest) {
  const configuredPin = getConfiguredPin();
  // If STUDIO_ACCESS_PIN is not configured, keep studio accessible (e.g., local dev)
  if (!configuredPin) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return NextResponse.next();
  }

  const expectedToken = await derivePinToken(configuredPin);
  const sessionCookie = request.cookies.get(PIN_COOKIE_NAME)?.value;

  if (sessionCookie && sessionCookie === expectedToken) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Phiên truy cập chưa được mở khóa. Vui lòng nhập mã PIN Studio." },
      { status: 401 }
    );
  }

  const loginUrl = new URL("/login", request.url);
  const nextPath = `${pathname}${search}`;
  if (nextPath && nextPath !== "/") {
    loginUrl.searchParams.set("next", nextPath);
  }
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};


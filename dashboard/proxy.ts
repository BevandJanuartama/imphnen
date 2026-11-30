import { NextResponse, type NextRequest } from "next/server";

// Basic Auth untuk seluruh dashboard dan endpoint API.
// Tanpa ini, siapa pun yang punya URL bisa mengubah status kandidat
// (endpoint PATCH memakai service role di server).
// Jika ADMIN_PASSWORD kosong, semua akses ditolak.

function unauthorized(): NextResponse {
  return new NextResponse("Autentikasi diperlukan", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="scout", charset="UTF-8"' },
  });
}

function passwordFromHeader(header: string | null): string | null {
  if (!header || !header.startsWith("Basic ")) return null;
  try {
    const decoded = atob(header.slice("Basic ".length).trim());
    const idx = decoded.indexOf(":");
    return idx >= 0 ? decoded.slice(idx + 1) : null;
  } catch {
    return null;
  }
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function proxy(request: NextRequest) {
  const expected = process.env.ADMIN_PASSWORD ?? "";
  if (!expected) {
    return new NextResponse("ADMIN_PASSWORD belum di-set di server", { status: 503 });
  }
  const given = passwordFromHeader(request.headers.get("authorization"));
  if (given === null || !safeEqual(given, expected)) {
    return unauthorized();
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

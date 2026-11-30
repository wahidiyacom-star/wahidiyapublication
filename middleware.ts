import { NextResponse, type NextRequest } from "next/server";

// দ্রুত গেট: সেশন কুকি না থাকলে লগইন পাতায় পাঠায়।
// আসল যাচাই (ডেটাবেসে সেশন আছে কি না) হয় সার্ভার লেআউট ও প্রতিটি অ্যাকশনে।
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (
    pathname === "/login" ||
    pathname === "/mobile" ||
    pathname.startsWith("/mobile/") ||
    pathname.startsWith("/api/v1/") ||
    req.cookies.has("bg_session")
  ) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|app-logo.png|manifest.webmanifest|sw.js|apple-touch-icon.png|pwa-192x192.png|pwa-512x512.png|pwa-maskable-512x512.png).*)"],
};

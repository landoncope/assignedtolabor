import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const GATED = ["/my", "/review", "/admin"];

/** Refreshes the Supabase session cookie and redirects signed-out users away from gated pages. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { pathname } = request.nextUrl;

  // Safety net: if Supabase ever falls back to the site URL, the auth code lands on
  // "/" instead of the callback route. Forward it so sign-in still completes.
  if (pathname === "/" && request.nextUrl.searchParams.has("code")) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    if (!url.searchParams.has("next")) url.searchParams.set("next", "/my");
    return NextResponse.redirect(url);
  }

  const { data: { user } } = await supabase.auth.getUser();
  const gated = GATED.some((p) => pathname === p || pathname.startsWith(p + "/"));
  if (pathname.startsWith("/auth/")) return response;
  // An anonymous upload session may see its own videos (/my sends it on to /my/videos), nothing else.
  if (gated && (!user || (user.is_anonymous && pathname !== "/my" && pathname !== "/my/videos"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }
  if (pathname === "/login" && user && !user.is_anonymous) {
    const url = request.nextUrl.clone();
    url.pathname = request.nextUrl.searchParams.get("next") || "/my";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|ffmpeg/|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)"],
};

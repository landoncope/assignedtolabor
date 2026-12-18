import Link from "next/link";
import { getViewer } from "@/lib/auth";
import Mark from "@/components/Mark";

/**
 * Top bar for the signed-in surfaces. Dashboard and My videos are separate tabs since
 * 2026-12-09 (Travis). On a phone the tabs scroll sideways and the name gives way to the mark.
 * The current tab is an ink pill and the name is set in gold display type, after the
 * reference page (2026-12-18).
 */
export default async function Nav({ current }: { current?: "my" | "videos" | "teams" | "review" | "admin" }) {
  const v = await getViewer();
  const signedIn = v && !v.isAnonymous;
  const link = (href: string, label: string, key: typeof current) => (
    <Link
      href={href}
      aria-current={current === key ? "page" : undefined}
      className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium ${current === key ? "bg-foreground text-background" : "text-muted hover:text-foreground"}`}
    >
      {label}
    </Link>
  );
  return (
    <header className="border-b border-line bg-card/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-3">
        <Link href="/" className="mr-auto flex shrink-0 items-center gap-2 font-display text-[15px] font-bold tracking-tight text-gold-ink" aria-label="Assigned To Labor">
          <Mark size={24} />
          <span className={signedIn ? "hidden md:inline" : ""}>Assigned To Labor</span>
        </Link>
        <nav className="flex min-w-0 items-center gap-1 overflow-x-auto" aria-label="Main">
          {signedIn && link("/my", "Dashboard", "my")}
          {v && link("/my/videos", "My videos", "videos")}
          {signedIn && link("/my/teams", "Teams", "teams")}
          {v?.isManager && link("/review", "Review", "review")}
          {v?.isAdmin && link("/admin", "Admin", "admin")}
          {signedIn ? (
            <form action="/auth/signout" method="post" className="shrink-0">
              <button className="whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm text-muted hover:text-foreground">Sign out</button>
            </form>
          ) : (
            <Link href="/login" className="shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm text-muted hover:text-foreground">Sign in</Link>
          )}
        </nav>
      </div>
    </header>
  );
}

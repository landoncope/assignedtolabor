import type { Metadata } from "next";
import Link from "next/link";
import Mark from "@/components/Mark";

// A parent's link carries its key in the address: keep it out of search engines and out of Referer headers.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The pages a parent or guardian sees (2026-12-18): no account and no tabs, just who is asking. */
export default function ParentLayout({ children }: LayoutProps<"/parent">) {
  return (
    <>
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 text-sm font-bold tracking-tight" aria-label="Assigned To Labor">
            <Mark size={22} />
            <span>Assigned <span className="text-gold">To</span> Labor</span>
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">{children}</main>
    </>
  );
}

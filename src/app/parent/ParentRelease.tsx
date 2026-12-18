import Link from "next/link";
import { PARENT_RELEASE_POINTS, PARENT_RELEASE_TITLE, RELEASE_VERSION } from "@/lib/release";

/** The parent release as a parent reads it: on their own page (/parent/<token>) and, alone, at /parent/release. */
export default function ParentRelease() {
  return (
    <section className="card" data-parent-release aria-labelledby="parent-release-title">
      <h2 id="parent-release-title" className="text-lg font-semibold">{PARENT_RELEASE_TITLE}</h2>
      <p className="mt-1 text-sm text-muted">By agreeing, this is what you say yes to.</p>
      <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-[15px] leading-snug">
        {PARENT_RELEASE_POINTS.map((p) => <li key={p}>{p}</li>)}
      </ul>
      <p className="mt-3 text-xs text-muted">Version of {RELEASE_VERSION}. The same words are in our <Link href="/terms#parent-release" className="underline">terms</Link>; how we handle what we collect is in our <Link href="/privacy" className="underline">privacy policy</Link>.</p>
    </section>
  );
}

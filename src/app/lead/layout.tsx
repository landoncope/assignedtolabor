import type { Viewport } from "next";

export const viewport: Viewport = { themeColor: "#1c1a17" };

/** Same dark, phone-first shell as the upload flow: part 2 hosts the recorder, which is built for it. */
export default function LeadLayout({ children }: LayoutProps<"/lead">) {
  return <div className="flex min-h-dvh flex-1 flex-col bg-ink text-white">{children}</div>;
}

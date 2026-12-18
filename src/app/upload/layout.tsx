import type { Viewport } from "next";

// The recorder's dark shell: the browser's own bars go dark with it.
export const viewport: Viewport = { themeColor: "#1c1a17" };

export default function UploadLayout({ children }: LayoutProps<"/upload">) {
  return <div className="flex min-h-dvh flex-1 flex-col bg-ink text-white">{children}</div>;
}

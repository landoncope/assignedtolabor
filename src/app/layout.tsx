import type { Metadata, Viewport } from "next";
import { Archivo, Inter } from "next/font/google";
import "./globals.css";

// The faces of theholyrebellion.org/assignedtolabor (2026-12-18): Inter for text, Archivo for headings.
const inter = Inter({ variable: "--font-inter", subsets: ["latin", "latin-ext"] });
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin", "latin-ext"] });

const description = "Share a short video of your faith. Reviewed by a local team and shared with the world.";

export const metadata: Metadata = {
  title: { default: "Assigned To Labor", template: "%s · Assigned To Labor" },
  description,
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  openGraph: { siteName: "Assigned To Labor", title: "Assigned To Labor", description, type: "website", url: "/" },
  twitter: { card: "summary_large_image" },
  // Google Search Console ownership of assignedtolabor.org (landoncope@gmail.com), which
  // Google's OAuth brand verification requires. Public token, not a secret. 2026-09-17.
  verification: { google: "AcgG5o-54F2AlqnLIVe4jcRqycJwanxZaUYoUSQCPFw" },
};

export const viewport: Viewport = { themeColor: "#f3ead8", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}

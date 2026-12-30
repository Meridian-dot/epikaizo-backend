import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// The website's heading font, so the dashboard looks like the same place. Served from our own site.
const rozha = localFont({ src: "../fonts/rozha-one.woff2", weight: "400", variable: "--font-rozha" });

export const metadata: Metadata = {
  title: "Epikaizo Guest House admin",
  description: "Staff dashboard",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${rozha.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

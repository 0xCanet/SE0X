import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SE0 — Free SEO Audit in 60 Seconds",
  description: "Get a free, instant SEO audit of any website. Analyze page speed, meta tags, headings, images, mobile-friendliness, and SSL security.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-[#0d1b2a] text-white">
        {children}
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import { PreferenceRoot } from "@/components/preferences/preference-root";
import { DEFAULT_LOCALE, DEFAULT_THEME, PREFERENCE_SCRIPT } from "@/lib/preferences";
import "./tokens.css";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "WellBeing Hub | Telkom University",
  description: "Mental well-being assessment platform for students and lecturers at Telkom University.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The inline script applies the saved theme and language attributes before
  // first paint; suppressHydrationWarning covers only those <html> attributes.
  return (
    <html lang={DEFAULT_LOCALE} data-theme={DEFAULT_THEME} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFERENCE_SCRIPT }}/>
      </head>
      <body className={`${inter.variable} font-sans antialiased min-h-screen`}>
        {/* Preferences are request data (cookies), so the tree renders inside Suspense.
            The fallback is the static shell every route shows while the request streams:
            a wordless, themed spinner (the language is not known yet), labelled in both. */}
        <Suspense fallback={<div className="wb-boot" role="status" aria-label="Memuat / Loading"><span className="wb-boot-spinner" aria-hidden="true"/></div>}>
          <PreferenceRoot>{children}</PreferenceRoot>
        </Suspense>
      </body>
    </html>
  );
}

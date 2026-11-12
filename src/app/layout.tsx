import type { Metadata } from "next";

import { APP_NAME, DEFAULT_LOCALE } from "@/lib/config";
import { latinFontVariables } from "@/lib/fonts/latin";

import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={DEFAULT_LOCALE} className={`${latinFontVariables} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}

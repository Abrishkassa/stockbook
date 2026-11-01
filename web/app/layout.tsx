import type { Metadata } from "next";
import { Noto_Sans_Ethiopic } from "next/font/google";
import type { ReactNode } from "react";
import { getRequestI18n } from "@/lib/i18n/server";
import "./globals.css";

const notoEthiopic = Noto_Sans_Ethiopic({
  subsets: ["ethiopic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ethiopic",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const { strings } = await getRequestI18n();
  return {
    title: strings.appName,
    description: strings.description,
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale } = await getRequestI18n();

  return (
    <html lang={locale} className={notoEthiopic.variable}>
      <body>{children}</body>
    </html>
  );
}

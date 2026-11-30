import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Hind_Siliguri, Inter } from "next/font/google";
import "./globals.css";
import { getOrg } from "@/lib/org";

const bn = Hind_Siliguri({ subsets: ["bengali", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-bn", display: "swap" });
const latin = Inter({ subsets: ["latin"], variable: "--font-latin", display: "swap" });

// ব্রাউজার ট্যাবের শিরোনামে প্রতিষ্ঠানের নাম (সেটিংস → প্রতিষ্ঠানের প্রোফাইল থেকে)
export async function generateMetadata(): Promise<Metadata> {
  const org = await getOrg();
  return {
    title: { default: `${org.displayName} — স্টক ম্যানেজমেন্ট`, template: `%s · ${org.displayName}` },
    description: "বই, মুদ্রণ, চালান, ফেরত ও স্টক ব্যবস্থাপনা",
    robots: { index: false, follow: false },
  };
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1c1717" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="bn" className={`${bn.variable} ${latin.variable}`}>
      <body>{children}</body>
    </html>
  );
}

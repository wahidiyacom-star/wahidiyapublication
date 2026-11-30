import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Hind_Siliguri, Inter } from "next/font/google";
import "./globals.css";
import { OfflineIndicator } from "@/components/OfflineIndicator";
import { getOrg } from "@/lib/org";

const bn = Hind_Siliguri({ subsets: ["bengali", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-bn", display: "swap" });
const latin = Inter({ subsets: ["latin"], variable: "--font-latin", display: "swap" });

// ব্রাউজার ট্যাবের শিরোনামে প্রতিষ্ঠানের নাম (সেটিংস → প্রতিষ্ঠানের প্রোফাইল থেকে)
export async function generateMetadata(): Promise<Metadata> {
  const org = await getOrg();
  const trimmedTitle = org.displayName.trim();
  const shortTitle = trimmedTitle.length <= 12 ? trimmedTitle : "বইঘর";
  return {
    title: { default: `${org.displayName} — স্টক ম্যানেজমেন্ট`, template: `%s · ${org.displayName}` },
    description: "বই, মুদ্রণ, চালান, ফেরত ও স্টক ব্যবস্থাপনা",
    robots: { index: false, follow: false },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: shortTitle,
    },
    icons: {
      icon: [
        { url: "/pwa-192x192.png", sizes: "192x192", type: "image/png" },
        { url: "/pwa-512x512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: "/apple-touch-icon.png",
    },
  };
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#8a1c2b" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="bn" className={`${bn.variable} ${latin.variable}`}>
      <body>
        {children}
        <OfflineIndicator />
      </body>
    </html>
  );
}

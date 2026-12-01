import type { ReactNode } from "react";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mob-sans",
  display: "swap",
});

const jbMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-mob-mono",
  display: "swap",
});

export default function MobileLayout({ children }: { children: ReactNode }) {
  return <div className={`${jakarta.variable} ${jbMono.variable}`}>{children}</div>;
}

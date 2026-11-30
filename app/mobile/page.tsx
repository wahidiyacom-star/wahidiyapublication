import type { Metadata } from "next";
import { MobileApp } from "@/components/mobile/MobileApp";

export const metadata: Metadata = {
  title: "মোবাইল POS",
  description: "আত-তুরাস ফাউন্ডেশন — মোবাইল স্টক ও বিক্রয় অ্যাপ",
};

export default function MobilePage() {
  return <MobileApp />;
}

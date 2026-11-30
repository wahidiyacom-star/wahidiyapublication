import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  compress: true,
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
    // একবার দেখা পাতায় ৩০ সেকেন্ডের মধ্যে ফিরে গেলে সার্ভারে না গিয়ে সাথে সাথে দেখায়।
    // চালান/বই সেভ করলে এই ক্যাশ নিজে থেকেই মুছে যায় (revalidatePath)।
    staleTimes: { dynamic: 30, static: 300 },
  },
};

export default nextConfig;

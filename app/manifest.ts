import type { MetadataRoute } from "next";
import { getOrg } from "@/lib/org";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  let orgName = "বইঘর";
  try {
    const org = await getOrg();
    if (org.name) orgName = org.name;
    else if (process.env.PUBLISHER_NAME) orgName = process.env.PUBLISHER_NAME;
  } catch {
    // fallback to default
  }

  const trimmed = orgName.trim();
  const shortName = trimmed.length <= 12 ? trimmed : "বইঘর";

  return {
    id: "/",
    name: `${orgName} — স্টক ম্যানেজমেন্ট`,
    short_name: shortName,
    description: "বই, মুদ্রণ, চালান, ফেরত ও স্টক ব্যবস্থাপনা",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f5f5f4",
    theme_color: "#8a1c2b",
    icons: [
      {
        src: "/pwa-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import { requireUser } from "@/lib/auth";
import { getOrg } from "@/lib/org";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  // দুটি কোয়েরি একসাথে চলে
  const [user, org] = await Promise.all([requireUser(), getOrg()]);
  return (
    <Shell user={{ name: user.name, role: user.role }} publisher={org.displayName} tagline={org.tagline} logo={org.logo}>
      {children}
    </Shell>
  );
}

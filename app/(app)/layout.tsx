import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import { requireUser } from "@/lib/auth";
import { getOrg } from "@/lib/org";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const org = await getOrg();
  return (
    <Shell user={{ name: user.name, role: user.role }} publisher={org.displayName} tagline={org.tagline} logo={org.logo}>
      {children}
    </Shell>
  );
}

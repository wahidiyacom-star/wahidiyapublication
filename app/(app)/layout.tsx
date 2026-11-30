import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  return (
    <Shell user={{ name: user.name, role: user.role }} publisher={process.env.PUBLISHER_NAME || "প্রকাশনী"}>
      {children}
    </Shell>
  );
}

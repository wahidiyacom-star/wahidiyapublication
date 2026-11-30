import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { PartyForm } from "../PartyForm";

export const metadata = { title: "নতুন পার্টি" };

export default async function NewParty() {
  await requireUser();
  return (
    <>
      <PageHeader title="নতুন পার্টি" sub="প্রেস, বাইন্ডার, বইবিক্রেতা, পরিবেশক বা পাঠক" crumbs={[{ href: "/parties", label: "পার্টি" }]} />
      <div style={{ maxWidth: 860 }}><PartyForm /></div>
    </>
  );
}

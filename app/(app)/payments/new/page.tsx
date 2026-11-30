import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { isoDate } from "@/lib/format";
import { sp, type SearchParams } from "@/lib/constants";
import { PaymentForm } from "./PaymentForm";
import { partyDues } from "@/lib/actions/payments";

export const metadata = { title: "নতুন আদায় / পরিশোধ" };

export default async function NewPayment({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const dir = sp(s.dir) === "out" ? "out" : "in";
  const party = Number(sp(s.party)) || 0;
  const doc = Number(sp(s.doc)) || 0;
  const [parties, dues] = await Promise.all([
    query<{ id: number; name: string; kind: string; phone: string | null; balance: number }>(
      `select p.id, p.name, p.kind, p.phone, coalesce(b.balance, 0)::float8 as balance
         from parties p left join party_balances b on b.party_id = p.id
        where p.active or p.id = $1 order by p.name`, [party]),
    party ? partyDues(party) : Promise.resolve([]),
  ]);
  return (
    <>
      <PageHeader title="নতুন আদায় / পরিশোধ" sub="পার্টির কাছ থেকে টাকা নেওয়া, বা পার্টিকে টাকা দেওয়া — প্রয়োজনে কিছু অংশ মওকুফ"
        crumbs={[{ href: "/payments", label: "আদায় ও পরিশোধ" }]} />
      <PaymentForm parties={parties} dues={dues} initialDir={dir} initialParty={party} initialDoc={doc} today={isoDate()} />
    </>
  );
}

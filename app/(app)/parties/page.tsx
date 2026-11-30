import Link from "next/link";
import { AutoSubmitSelect } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { date, num, tk } from "@/lib/format";
import { PARTY_KINDS, balanceLabel, sp, type SearchParams } from "@/lib/constants";

export const metadata = { title: "পার্টি" };

export default async function Parties({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const q = sp(s.q), kind = sp(s.kind) in PARTY_KINDS ? sp(s.kind) : "", show = sp(s.show);
  const where = [show === "all" ? "true" : "p.active"];
  if (show === "due") where.push("coalesce(pb.balance, 0) <> 0");
  const params: unknown[] = [];
  if (q) { params.push(`%${q}%`); where.push(`(p.name ilike $${params.length} or p.phone ilike $${params.length})`); }
  if (kind) { params.push(kind); where.push(`p.kind = $${params.length}`); }
  const rows = await query<{ id: number; name: string; kind: string; phone: string | null; default_discount: number; active: boolean; sales: number; copies: number; last_date: string | null; balance: number }>(
    `with t as (
       select d.party_id,
              sum((case d.type when 'dispatch' then 1 when 'return' then -1 else 0 end) * l.qty * l.sale_price) as sales,
              sum(case d.type when 'dispatch' then l.qty when 'return' then -l.qty else 0 end) as copies,
              max(d.doc_date) as last_date
         from documents d join document_lines l on l.document_id = d.id
        where d.status = 'posted' and d.party_id is not null
        group by d.party_id
     )
     select p.id, p.name, p.kind, p.phone, p.default_discount::float8 as default_discount, p.active,
            coalesce(t.sales, 0)::float8 as sales, coalesce(t.copies, 0)::int as copies, t.last_date,
            coalesce(pb.balance, 0)::float8 as balance
       from parties p left join t on t.party_id = p.id left join party_balances pb on pb.party_id = p.id
      where ${where.join(" and ")}
      order by p.name limit 500`, params);

  return (
    <>
      <PageHeader
        title="পার্টি"
        sub="প্রেস ও বাইন্ডার, বইবিক্রেতা, পরিবেশক এবং সরাসরি পাঠক"
        actions={<Link className="btn btn-primary" href="/parties/new"><Icon name="plus" size={16} />নতুন পার্টি</Link>}
      />
      <section className="card">
        <form className="toolbar" role="search">
          <div className="grow input-icon"><Icon name="search" size={16} /><input className="input" name="q" defaultValue={q} placeholder="নাম বা ফোন" aria-label="খুঁজুন" /></div>
          <AutoSubmitSelect className="select" name="kind" defaultValue={kind} aria-label="ধরন">
            <option value="">সব ধরন</option>
            {Object.entries(PARTY_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </AutoSubmitSelect>
          <AutoSubmitSelect className="select" name="show" defaultValue={show} aria-label="সক্রিয়">
            <option value="">সক্রিয়</option><option value="due">শুধু বকেয়া আছে</option><option value="all">নিষ্ক্রিয়সহ সব</option>
          </AutoSubmitSelect>
          <button className="btn" type="submit">খুঁজুন</button>
        </form>
        {rows.length === 0 ? (
          <Empty icon="users" title={q || kind ? "কিছু পাওয়া যায়নি" : "এখনো কোনো পার্টি নেই"}
            action={<Link className="btn btn-primary" href="/parties/new">পার্টি যোগ করুন</Link>}>
            {q || kind ? null : "চালান লেখার আগে প্রেস ও বইবিক্রেতাদের যোগ করুন।"}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="responsive">
              <thead><tr><th>নাম</th><th>ধরন</th><th>ফোন</th><th className="num">ডিফল্ট ছাড়</th><th className="num">নিট বিক্রি (কপি)</th><th className="num">নিট বিক্রয়</th><th className="num">বকেয়া</th><th>শেষ লেনদেন</th></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td className="full"><Link className="row-link" href={`/parties/${p.id}`}><span className="title">{p.name}</span>{!p.active && <span className="badge plain tone-neutral" style={{ marginLeft: 8 }}>নিষ্ক্রিয়</span>}</Link></td>
                    <td><span className="badge plain tone-neutral">{PARTY_KINDS[p.kind]}</span></td>
                    <td className="mono hide-sm">{p.phone ?? "—"}</td>
                    <td className="num hide-sm">{p.default_discount ? `${p.default_discount}%` : "—"}</td>
                    <td className="num hide-sm">{p.kind === "press" ? "—" : num(p.copies)}</td>
                    <td className="num hide-sm">{p.kind === "press" ? "—" : tk(p.sales)}</td>
                    <td className="num">
                      {Math.abs(p.balance) < 0.005 ? <span className="muted">—</span> : (
                        <span style={{ color: p.balance > 0 ? "var(--warn)" : "var(--info)", fontWeight: 600 }}>
                          {balanceLabel(p.balance)} {tk(Math.abs(p.balance))}
                        </span>
                      )}
                    </td>
                    <td className="nowrap hide-sm">{date(p.last_date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

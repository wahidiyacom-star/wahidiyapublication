import Link from "next/link";
import { AutoSubmitSelect } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader, Pager } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { date, tk } from "@/lib/format";
import { PAGE_SIZE, PAY_METHODS, sp, type SearchParams } from "@/lib/constants";

export const metadata = { title: "আদায় ও পরিশোধ" };

type Row = { id: number; pay_no: string; direction: string; pay_date: string; amount: number; waiver: number; method: string;
  reference: string | null; party_id: number; party: string; doc_no: string | null; document_id: number | null };

export default async function Payments({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const f = { dir: ["in", "out"].includes(sp(s.dir)) ? sp(s.dir) : "", party: sp(s.party), method: sp(s.method) in PAY_METHODS ? sp(s.method) : "",
    from: sp(s.from), to: sp(s.to), q: sp(s.q) };
  const page = Math.max(1, Number(sp(s.page)) || 1);
  const deleted = sp(s.deleted);
  const where = ["true"]; const params: unknown[] = [];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replaceAll("?", `$${params.length}`)); };
  if (f.dir) add("pm.direction = ?", f.dir);
  if (f.party) add("pm.party_id = ?::int", f.party);
  if (f.method) add("pm.method = ?", f.method);
  if (f.from) add("pm.pay_date >= ?::date", f.from);
  if (f.to) add("pm.pay_date <= ?::date", f.to);
  if (f.q) add("(pm.pay_no ilike ? or pm.reference ilike ? or p.name ilike ?)", `%${f.q}%`);
  const w = where.join(" and ");
  const base = `from payments pm join parties p on p.id = pm.party_id left join documents d on d.id = pm.document_id where ${w}`;
  const [rows, sum, parties, totals] = await Promise.all([
    query<Row>(`select pm.id, pm.pay_no, pm.direction, pm.pay_date, pm.amount::float8 as amount, pm.waiver::float8 as waiver, pm.method,
                       pm.reference, pm.party_id, p.name as party, d.doc_no, pm.document_id
                  ${base} order by pm.pay_date desc, pm.id desc limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params),
    query<{ n: number; in_amt: number; out_amt: number; in_waiver: number; out_waiver: number }>(
      `select count(*)::int as n,
              coalesce(sum(pm.amount) filter (where pm.direction = 'in'), 0)::float8 as in_amt,
              coalesce(sum(pm.amount) filter (where pm.direction = 'out'), 0)::float8 as out_amt,
              coalesce(sum(pm.waiver) filter (where pm.direction = 'in'), 0)::float8 as in_waiver,
              coalesce(sum(pm.waiver) filter (where pm.direction = 'out'), 0)::float8 as out_waiver ${base}`, params),
    query<{ id: number; name: string }>(`select id, name from parties order by name`),
    query<{ receivable: number; payable: number }>(
      `select coalesce(sum(balance) filter (where balance > 0), 0)::float8 as receivable,
              coalesce(-sum(balance) filter (where balance < 0), 0)::float8 as payable from party_balances`),
  ]);
  const t = sum[0];
  const filtered = Boolean(f.dir || f.party || f.method || f.from || f.to || f.q);
  const qs = (o: Record<string, string>) => { const u = new URLSearchParams({ ...f, ...o }); for (const [k, v] of [...u.entries()]) if (!v) u.delete(k); const x = u.toString(); return `/payments${x ? `?${x}` : ""}`; };

  return (
    <>
      <PageHeader
        title="আদায় ও পরিশোধ"
        sub="পার্টির কাছ থেকে নেওয়া টাকা (আদায়), পার্টিকে দেওয়া টাকা (পরিশোধ) এবং মওকুফ"
        actions={<>
          <Link className="btn" href="/payments/new?dir=out"><Icon name="send" size={16} />নতুন পরিশোধ</Link>
          <Link className="btn btn-primary" href="/payments/new?dir=in"><Icon name="wallet" size={16} />নতুন আদায়</Link>
        </>}
      />
      {deleted && <div className="alert alert-ok"><Icon name="check" size={17} /><span><b className="mono">{deleted}</b> মুছে ফেলা হয়েছে, পার্টির হিসাব নতুন করে হিসাব হয়েছে।</span></div>}
      <div className="stats">
        <div className="card stat"><div className="label">বাজারে মোট পাওনা</div><div className="value">{tk(totals[0]?.receivable)}</div>
          <div className="foot"><Link className="link" href="/reports?r=dues">বকেয়া তালিকা →</Link></div></div>
        <div className="card stat"><div className="label">মোট দেনা</div><div className="value">{tk(totals[0]?.payable)}</div><div className="foot">প্রেস ও উৎপাদকের কাছে</div></div>
        <div className="card stat"><div className="label">{filtered ? "এই তালিকায় আদায়" : "মোট আদায়"}</div><div className="value">{tk(t?.in_amt)}</div>
          <div className="foot">{t?.in_waiver ? `মওকুফ ${tk(t.in_waiver)}` : "মওকুফ নেই"}</div></div>
        <div className="card stat"><div className="label">{filtered ? "এই তালিকায় পরিশোধ" : "মোট পরিশোধ"}</div><div className="value">{tk(t?.out_amt)}</div>
          <div className="foot">{t?.out_waiver ? `পার্টির মওকুফ ${tk(t.out_waiver)}` : "—"}</div></div>
      </div>
      <div style={{ marginBottom: 14, overflowX: "auto" }}>
        <nav className="tabs" aria-label="ধরন">
          <Link href={qs({ dir: "", page: "" })} aria-current={!f.dir ? "page" : undefined}>সব</Link>
          <Link href={qs({ dir: "in", page: "" })} aria-current={f.dir === "in" ? "page" : undefined}>আদায়</Link>
          <Link href={qs({ dir: "out", page: "" })} aria-current={f.dir === "out" ? "page" : undefined}>পরিশোধ</Link>
        </nav>
      </div>
      <section className="card">
        <form className="toolbar" role="search">
          {f.dir && <input type="hidden" name="dir" value={f.dir} />}
          <div className="grow input-icon"><Icon name="search" size={16} /><input className="input" name="q" defaultValue={f.q} placeholder="রসিদ নং, লেনদেন নং বা পার্টি" aria-label="খুঁজুন" /></div>
          <AutoSubmitSelect className="select" name="party" defaultValue={f.party} aria-label="পার্টি">
            <option value="">সব পার্টি</option>
            {parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </AutoSubmitSelect>
          <AutoSubmitSelect className="select" name="method" defaultValue={f.method} aria-label="মাধ্যম">
            <option value="">সব মাধ্যম</option>
            {Object.entries(PAY_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </AutoSubmitSelect>
          <input className="input" type="date" name="from" defaultValue={f.from} aria-label="শুরুর তারিখ" />
          <input className="input" type="date" name="to" defaultValue={f.to} aria-label="শেষ তারিখ" />
          <button className="btn" type="submit">ফিল্টার</button>
          {filtered && <Link className="btn btn-ghost" href="/payments">মুছুন</Link>}
        </form>
        {rows.length === 0 ? (
          <Empty icon="wallet" title={filtered ? "এই ফিল্টারে কিছু নেই" : "এখনো কোনো আদায় বা পরিশোধ নেই"}
            action={<Link className="btn btn-primary" href="/payments/new?dir=in">প্রথম আদায় লিখুন</Link>} />
        ) : (
          <div className="table-wrap">
            <table className="responsive">
              <thead><tr><th>রসিদ নং</th><th>তারিখ</th><th>ধরন</th><th>পার্টি</th><th>মাধ্যম</th><th className="num">টাকা</th><th className="num">মওকুফ</th><th>চালান</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><Link className="link mono" href={`/payments/${r.id}`}>{r.pay_no}</Link></td>
                    <td className="nowrap">{date(r.pay_date)}</td>
                    <td><span className={`badge ${r.direction === "in" ? "tone-in" : "tone-out"}`}>{r.direction === "in" ? "আদায়" : "পরিশোধ"}</span></td>
                    <td className="full"><Link className="row-link" href={`/parties/${r.party_id}`}><span className="title">{r.party}</span></Link>{r.reference && <div className="meta">{r.reference}</div>}</td>
                    <td className="hide-sm">{PAY_METHODS[r.method] ?? r.method}</td>
                    <td className="num"><b>{tk(r.amount)}</b></td>
                    <td className="num hide-sm">{r.waiver ? tk(r.waiver) : "—"}</td>
                    <td className="hide-sm">{r.document_id ? <Link className="link mono" href={`/documents/${r.document_id}`}>{r.doc_no}</Link> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager base="/payments" params={f} page={page} total={t?.n ?? 0} size={PAGE_SIZE} />
      </section>
    </>
  );
}

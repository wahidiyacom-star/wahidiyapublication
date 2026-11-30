import Link from "next/link";
import type { ReactNode } from "react";
import { AutoSubmitSelect } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { date, num, tk } from "@/lib/format";
import { locationOptions, producerOptions } from "@/lib/queries";
import { defaultRange, partyReport, salesReport, stockReport } from "@/lib/reports";
import { PARTY_KINDS, sp, type SearchParams } from "@/lib/constants";

export const metadata = { title: "রিপোর্ট" };

const TABS = [
  { key: "stock", label: "স্টক রিপোর্ট" },
  { key: "sales", label: "বইভিত্তিক বিক্রয়" },
  { key: "parties", label: "পার্টিভিত্তিক বিক্রয়" },
];

export default async function Reports({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const r = TABS.some((t) => t.key === sp(s.r)) ? sp(s.r) : "stock";
  const { from, to } = defaultRange(sp(s.from), sp(s.to));
  const location = sp(s.location), cat = sp(s.cat), producer = sp(s.producer);
  const exportQs = new URLSearchParams({ r, from, to, location, cat, producer }).toString();

  return (
    <>
      <PageHeader
        title="রিপোর্ট"
        sub="সব রিপোর্ট CSV হিসেবে নামিয়ে Excel বা Google Sheets-এ খোলা যায়"
        actions={<>
          <a className="btn" href={`/api/export?r=documents&from=${from}&to=${to}`}><Icon name="download" size={16} />চালানের বিস্তারিত CSV</a>
          <a className="btn btn-primary" href={`/api/export?${exportQs}`}><Icon name="download" size={16} />এই রিপোর্ট CSV</a>
        </>}
      />
      <div style={{ marginBottom: 14, overflowX: "auto" }}>
        <nav className="tabs" aria-label="রিপোর্ট">
          {TABS.map((t) => <Link key={t.key} href={`/reports?r=${t.key}`} aria-current={r === t.key ? "page" : undefined}>{t.label}</Link>)}
        </nav>
      </div>
      {r === "stock" ? <StockTab location={location} cat={cat} producer={producer} /> : r === "sales" ? <SalesTab from={from} to={to} producer={producer} /> : <PartiesTab from={from} to={to} />}
    </>
  );
}

function RangeForm({ r, from, to, extra }: { r: string; from: string; to: string; extra?: ReactNode }) {
  return (
    <form className="toolbar">
      <input type="hidden" name="r" value={r} />
      {extra}
      <label className="small muted" htmlFor="from">সময়কাল</label>
      <input className="input" type="date" id="from" name="from" defaultValue={from} aria-label="শুরু" />
      <span className="muted">থেকে</span>
      <input className="input" type="date" name="to" defaultValue={to} aria-label="শেষ" />
      <button className="btn" type="submit">দেখুন</button>
      <span className="muted small">{date(from)} – {date(to)}</span>
    </form>
  );
}

async function StockTab({ location, cat, producer }: { location: string; cat: string; producer: string }) {
  const [{ locs, rows }, locations, cats, producers] = await Promise.all([
    stockReport(location, cat, producer), locationOptions(),
    query<{ category: string }>(`select distinct category from books where category is not null order by 1`),
    producerOptions(),
  ]);
  const totalCopies = rows.reduce((a, b) => a + b.total, 0);
  const totalValue = rows.reduce((a, b) => a + b.value, 0);
  return (
    <section className="card">
      <form className="toolbar">
        <input type="hidden" name="r" value="stock" />
        <AutoSubmitSelect className="select" name="location" defaultValue={location} aria-label="লোকেশন">
          <option value="">সব লোকেশন</option>
          {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </AutoSubmitSelect>
        <ProducerSelect producers={producers} value={producer} />
        <AutoSubmitSelect className="select" name="cat" defaultValue={cat} aria-label="ক্যাটাগরি">
          <option value="">সব ক্যাটাগরি</option>
          {cats.map((c) => <option key={c.category}>{c.category}</option>)}
        </AutoSubmitSelect>
        <span className="muted small" style={{ marginLeft: "auto" }}>{num(rows.length)}টি টাইটেল · {num(totalCopies)} কপি · {tk(totalValue)}</span>
      </form>
      {rows.length === 0 ? <Empty icon="book" title="কোনো বই নেই" /> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>বই</th>{locs.map((l) => <th key={l.id} className="num">{l.name}</th>)}{locs.length > 1 && <th className="num">মোট</th>}<th className="num">মূল্য (খরচে)</th></tr></thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id}>
                  <td><Link className="row-link" href={`/books/${b.id}`}><div className="title">{b.title}</div><div className="meta">{b.author}{b.isbn ? ` · ${b.isbn}` : ""}</div></Link></td>
                  {b.byLoc.map((q, i) => <td key={i} className="num" style={{ color: q === 0 ? "var(--text-3)" : undefined }}>{num(q)}</td>)}
                  {locs.length > 1 && <td className="num"><b>{num(b.total)}</b></td>}
                  <td className="num">{tk(b.value)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>মোট</td>
                {locs.map((l, i) => <td key={l.id} className="num">{num(rows.reduce((a, b) => a + b.byLoc[i], 0))}</td>)}
                {locs.length > 1 && <td className="num">{num(totalCopies)}</td>}
                <td className="num">{tk(totalValue)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

async function SalesTab({ from, to, producer }: { from: string; to: string; producer: string }) {
  const [rows, producers] = await Promise.all([salesReport(from, to, producer), producerOptions()]);
  const t = rows.reduce((a, r) => ({ sold: a.sold + r.sold, ret: a.ret + r.returned, value: a.value + r.value }), { sold: 0, ret: 0, value: 0 });
  return (
    <>
      <div className="stats">
        <div className="card stat"><div className="label">প্রেরণ</div><div className="value">{num(t.sold)}</div><div className="foot">কপি</div></div>
        <div className="card stat"><div className="label">ফেরত</div><div className="value">{num(t.ret)}</div><div className="foot">{t.sold ? `${Math.round((t.ret / t.sold) * 100)}% ফেরত হার` : "—"}</div></div>
        <div className="card stat"><div className="label">নিট বিক্রি</div><div className="value">{num(t.sold - t.ret)}</div><div className="foot">কপি</div></div>
        <div className="card stat"><div className="label">নিট বিক্রয় মূল্য</div><div className="value">{tk(t.value)}</div><div className="foot">ছাড়ের পর</div></div>
      </div>
      <section className="card">
        <RangeForm r="sales" from={from} to={to} extra={<ProducerSelect producers={producers} value={producer} />} />
        {rows.length === 0 ? <Empty icon="chart" title="এই সময়ে কোনো বিক্রয় নেই" /> : (
          <div className="table-wrap">
            <table className="responsive">
              <thead><tr><th>বই</th><th className="num">প্রেরণ</th><th className="num">ফেরত</th><th className="num">নিট কপি</th><th className="num">নিট বিক্রয়</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="full"><Link className="row-link" href={`/books/${r.id}`}><div className="title">{r.title}</div><div className="meta">{r.author}</div></Link></td>
                    <td className="num hide-sm">{num(r.sold)}</td>
                    <td className="num hide-sm">{num(r.returned)}</td>
                    <td className="num"><b>{num(r.sold - r.returned)}</b></td>
                    <td className="num">{tk(r.value)}</td>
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

async function PartiesTab({ from, to }: { from: string; to: string }) {
  const rows = await partyReport(from, to);
  const max = Math.max(1, ...rows.map((r) => r.out_value - r.ret_value));
  return (
    <section className="card">
      <RangeForm r="parties" from={from} to={to} />
      {rows.length === 0 ? <Empty icon="users" title="এই সময়ে কোনো বিক্রয় নেই" /> : (
        <div className="table-wrap">
          <table className="responsive">
            <thead><tr><th>পার্টি</th><th className="num">প্রেরণ কপি</th><th className="num">ফেরত কপি</th><th className="num">ফেরত হার</th><th className="num">নিট বিক্রয়</th><th style={{ width: "22%" }} className="hide-sm" /></tr></thead>
            <tbody>
              {rows.map((r) => {
                const net = r.out_value - r.ret_value;
                return (
                  <tr key={r.id}>
                    <td className="full"><Link className="row-link" href={`/parties/${r.id}`}><div className="title">{r.name}</div><div className="meta">{PARTY_KINDS[r.kind]}</div></Link></td>
                    <td className="num hide-sm">{num(r.sold)}</td>
                    <td className="num hide-sm">{num(r.returned)}</td>
                    <td className="num">{r.sold ? `${Math.round((r.returned / r.sold) * 100)}%` : "—"}</td>
                    <td className="num"><b>{tk(net)}</b></td>
                    <td className="hide-sm"><div className="bar-track" style={{ marginTop: 0 }}><div className="bar-fill" style={{ width: `${(Math.max(0, net) / max) * 100}%` }} /></div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ProducerSelect({ producers, value }: { producers: { id: number; name: string }[]; value: string }) {
  if (producers.length === 0) return null;
  return (
    <AutoSubmitSelect className="select" name="producer" defaultValue={value} aria-label="উৎপাদক">
      <option value="">সব উৎপাদক</option>
      {producers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </AutoSubmitSelect>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";
import { AutoSubmitSelect } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { date, num, tk } from "@/lib/format";
import { locationOptions, producerOptions } from "@/lib/queries";
import { defaultRange, duesReport, giftsReport, partyReport, paymentsReport, salesReport, stockReport } from "@/lib/reports";
import { PARTY_KINDS, PAY_METHODS, balanceLabel, sp, type SearchParams } from "@/lib/constants";

export const metadata = { title: "রিপোর্ট" };

const TABS = [
  { key: "stock", label: "স্টক রিপোর্ট" },
  { key: "sales", label: "বইভিত্তিক বিক্রয়" },
  { key: "parties", label: "পার্টিভিত্তিক বিক্রয়" },
  { key: "dues", label: "বকেয়া" },
  { key: "payments", label: "আদায় ও পরিশোধ" },
  { key: "gifts", label: "উপহার" },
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
          <Link href="/cashflow">নগদ প্রবাহ</Link>
        </nav>
      </div>
      {r === "stock" ? <StockTab location={location} cat={cat} producer={producer} />
        : r === "sales" ? <SalesTab from={from} to={to} producer={producer} />
        : r === "dues" ? <DuesTab />
        : r === "payments" ? <PaymentsTab from={from} to={to} />
        : r === "gifts" ? <GiftsTab from={from} to={to} />
        : <PartiesTab from={from} to={to} />}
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
  const outCount = rows.filter((b) => b.total <= 0).length;
  const topLoc = locs.map((l, i) => ({ name: l.name, q: rows.reduce((a, b) => a + b.byLoc[i], 0) })).sort((a, b) => b.q - a.q)[0];
  return (
    <>
    <div className="stats">
      <div className="card stat"><div className="label">টাইটেল</div><div className="value">{num(rows.length)}</div><div className="foot">স্টক শেষ {num(outCount)}টি</div></div>
      <div className="card stat"><div className="label">মোট মজুদ</div><div className="value">{num(totalCopies)}</div><div className="foot">কপি · {num(locs.length)}টি লোকেশন</div></div>
      <div className="card stat"><div className="label">মজুদের মূল্য</div><div className="value">{tk(totalValue)}</div><div className="foot">উৎপাদন খরচে</div></div>
      <div className="card stat"><div className="label">সবচেয়ে বেশি মজুদ</div><div className="value" style={{ fontSize: 20 }}>{topLoc?.name ?? "—"}</div><div className="foot">{topLoc ? `${num(topLoc.q)} কপি` : ""}</div></div>
    </div>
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
                  <td><Link className="row-link" href={`/stock/${b.id}`}><div className="title">{b.title}</div><div className="meta">{b.author}{b.isbn ? ` · ${b.isbn}` : ""}</div></Link></td>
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
    </>
  );
}

async function SalesTab({ from, to, producer }: { from: string; to: string; producer: string }) {
  const [rows, producers] = await Promise.all([salesReport(from, to, producer), producerOptions()]);
  const t = rows.reduce((a, r) => ({ sold: a.sold + r.sold, ret: a.ret + r.returned, value: a.value + r.value, cost: a.cost + r.cost }), { sold: 0, ret: 0, value: 0, cost: 0 });
  return (
    <>
      <div className="stats">
        <div className="card stat"><div className="label">প্রেরণ</div><div className="value">{num(t.sold)}</div><div className="foot">কপি</div></div>
        <div className="card stat"><div className="label">ফেরত</div><div className="value">{num(t.ret)}</div><div className="foot">{t.sold ? `${Math.round((t.ret / t.sold) * 100)}% ফেরত হার` : "—"}</div></div>
        <div className="card stat"><div className="label">নিট বিক্রি</div><div className="value">{num(t.sold - t.ret)}</div><div className="foot">কপি</div></div>
        <div className="card stat"><div className="label">নিট বিক্রয় মূল্য</div><div className="value">{tk(t.value)}</div><div className="foot">ছাড়ের পর · উৎপাদন খরচ {tk(t.cost)}</div></div>
        <div className="card stat"><div className="label">মোট লাভ</div><div className="value" style={{ color: t.value - t.cost >= 0 ? "var(--ok)" : "var(--danger)" }}>{tk(t.value - t.cost)}</div>
          <div className="foot">{t.value > 0 ? `বিক্রয়ের ${Math.round(((t.value - t.cost) / t.value) * 100)}%` : "—"} · চার্জ/ছাড় বাদে</div></div>
      </div>
      <section className="card">
        <RangeForm r="sales" from={from} to={to} extra={<ProducerSelect producers={producers} value={producer} />} />
        {rows.length === 0 ? <Empty icon="chart" title="এই সময়ে কোনো বিক্রয় নেই" /> : (
          <div className="table-wrap">
            <table className="responsive">
              <thead><tr><th>বই</th><th className="num">প্রেরণ</th><th className="num">ফেরত</th><th className="num">নিট কপি</th><th className="num">নিট বিক্রয়</th><th className="num">উৎপাদন খরচ</th><th className="num">লাভ</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="full"><Link className="row-link" href={`/books/${r.id}`}><div className="title">{r.title}</div><div className="meta">{r.author}</div></Link></td>
                    <td className="num hide-sm">{num(r.sold)}</td>
                    <td className="num hide-sm">{num(r.returned)}</td>
                    <td className="num"><b>{num(r.sold - r.returned)}</b></td>
                    <td className="num">{tk(r.value)}</td>
                    <td className="num hide-sm">{tk(r.cost)}</td>
                    <td className="num"><b style={{ color: r.value - r.cost >= 0 ? "var(--ok)" : "var(--danger)" }}>{tk(r.value - r.cost)}</b></td>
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
  const t = rows.reduce((a, r) => ({ sold: a.sold + r.sold, ret: a.ret + r.returned, out: a.out + r.out_value, retV: a.retV + r.ret_value }), { sold: 0, ret: 0, out: 0, retV: 0 });
  const top = rows[0];
  return (
    <>
    <div className="stats">
      <div className="card stat"><div className="label">পার্টি</div><div className="value">{num(rows.length)}</div><div className="foot">এই সময়ে কেনাবেচা করেছেন</div></div>
      <div className="card stat"><div className="label">নিট কপি</div><div className="value">{num(t.sold - t.ret)}</div><div className="foot">প্রেরণ {num(t.sold)} · ফেরত {num(t.ret)}</div></div>
      <div className="card stat"><div className="label">নিট বিক্রয়</div><div className="value">{tk(t.out - t.retV)}</div><div className="foot">ফেরত বাদে {t.sold ? `· ফেরত হার ${Math.round((t.ret / t.sold) * 100)}%` : ""}</div></div>
      <div className="card stat"><div className="label">শীর্ষ পার্টি</div><div className="value" style={{ fontSize: 20 }}>{top?.name ?? "—"}</div><div className="foot">{top ? tk(top.out_value - top.ret_value) : ""}</div></div>
    </div>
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
            <tfoot><tr><td>মোট</td><td className="num hide-sm">{num(t.sold)}</td><td className="num hide-sm">{num(t.ret)}</td><td className="num">{t.sold ? `${Math.round((t.ret / t.sold) * 100)}%` : "—"}</td><td className="num">{tk(t.out - t.retV)}</td><td className="hide-sm" /></tr></tfoot>
          </table>
        </div>
      )}
    </section>
    </>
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

async function DuesTab() {
  const rows = await duesReport();
  const rec = rows.filter((r) => r.balance > 0), pay = rows.filter((r) => r.balance < 0);
  const sum = (a: typeof rows) => a.reduce((x, r) => x + Math.abs(r.balance), 0);
  const table = (list: typeof rows, title: string, dir: "in" | "out") => (
    <section className="card" style={{ marginBottom: 18 }}>
      <div className="card-head"><div><h2>{title}</h2><p>মোট {tk(sum(list))} · {num(list.length)} পার্টি</p></div></div>
      {list.length === 0 ? <Empty icon="check" title="কিছু নেই" /> : (
        <div className="table-wrap">
          <table className="responsive">
            <thead><tr><th>পার্টি</th><th>ফোন</th><th>সবচেয়ে পুরনো বাকি</th><th>শেষ লেনদেন</th><th className="num">পরিমাণ</th><th /></tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td className="full"><Link className="row-link" href={`/parties/${r.id}#ledger`}><div className="title">{r.name}</div><div className="meta">{PARTY_KINDS[r.kind]}</div></Link></td>
                  <td className="mono hide-sm">{r.phone ?? "—"}</td>
                  <td className="nowrap hide-sm">{date(r.oldest)}</td>
                  <td className="nowrap hide-sm">{date(r.last_pay)}</td>
                  <td className="num"><b>{tk(Math.abs(r.balance))}</b></td>
                  <td className="num"><Link className="btn btn-sm" href={`/payments/new?dir=${dir}&party=${r.id}`}>{dir === "in" ? "আদায়" : "পরিশোধ"}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
  const old = rec.filter((r) => r.oldest && (Date.now() - new Date(r.oldest).getTime()) / 86400000 > 30);
  return (
    <>
      <div className="stats">
        <div className="card stat"><div className="label">মোট পাওনা</div><div className="value" style={{ color: "var(--ok)" }}>{tk(sum(rec))}</div><div className="foot">{num(rec.length)} পার্টির কাছে</div></div>
        <div className="card stat"><div className="label">মোট দেনা</div><div className="value" style={{ color: "var(--danger)" }}>{tk(sum(pay))}</div><div className="foot">{num(pay.length)} পার্টিকে দিতে হবে</div></div>
        <div className="card stat"><div className="label">নিট অবস্থান</div><div className="value">{sum(rec) - sum(pay) < 0 ? "−" : ""}{tk(Math.abs(sum(rec) - sum(pay)))}</div><div className="foot">পাওনা − দেনা</div></div>
        <div className="card stat"><div className="label">৩০ দিনের পুরনো বাকি</div><div className="value" style={{ color: old.length ? "var(--danger)" : undefined }}>{tk(sum(old))}</div><div className="foot">{num(old.length)} পার্টি</div></div>
      </div>
      {table(rec, "পাওনা — পার্টির কাছে আমাদের টাকা", "in")}
      {table(pay, "দেনা — পার্টিকে আমাদের দিতে হবে", "out")}
      <p className="hint">{balanceLabel(1)}: বিক্রয়, ফেরত, আদায় ও মওকুফের পর বাকি। উৎপাদকের দেনা = তাঁদের যে বই অন্যের কাছে বিক্রি বা উপহার হয়েছে, তার গুদামজাত মূল্য, পরিশোধ বাদে।</p>
    </>
  );
}

async function PaymentsTab({ from, to }: { from: string; to: string }) {
  const rows = await paymentsReport(from, to);
  const t = rows.reduce((a, r) => {
    if (r.direction === "in") { a.in += r.amount; a.inW += r.waiver; } else { a.out += r.amount; a.outW += r.waiver; }
    a.by[r.method] = (a.by[r.method] ?? 0) + (r.direction === "in" ? r.amount : -r.amount);
    return a;
  }, { in: 0, inW: 0, out: 0, outW: 0, by: {} as Record<string, number> });
  return (
    <>
      <div className="stats">
        <div className="card stat"><div className="label">আদায়</div><div className="value">{tk(t.in)}</div><div className="foot">মওকুফ {tk(t.inW)}</div></div>
        <div className="card stat"><div className="label">পরিশোধ</div><div className="value">{tk(t.out)}</div><div className="foot">পার্টির মওকুফ {tk(t.outW)}</div></div>
        <div className="card stat"><div className="label">নিট নগদ প্রবাহ</div><div className="value">{tk(t.in - t.out)}</div>
          <div className="foot">{Object.entries(t.by).map(([k, v]) => `${PAY_METHODS[k] ?? k} ${tk(v)}`).join(" · ") || "—"}</div></div>
      </div>
      <section className="card">
        <RangeForm r="payments" from={from} to={to} />
        {rows.length === 0 ? <Empty icon="wallet" title="এই সময়ে কোনো আদায় বা পরিশোধ নেই" /> : (
          <div className="table-wrap">
            <table className="responsive">
              <thead><tr><th>রসিদ</th><th>তারিখ</th><th>ধরন</th><th>পার্টি</th><th>মাধ্যম</th><th className="num">টাকা</th><th className="num">মওকুফ</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td><Link className="link mono" href={`/payments/${r.id}`}>{r.pay_no}</Link></td>
                    <td className="nowrap">{date(r.pay_date)}</td>
                    <td><span className={`badge ${r.direction === "in" ? "tone-in" : "tone-out"}`}>{r.direction === "in" ? "আদায়" : "পরিশোধ"}</span></td>
                    <td className="full">{r.party}</td>
                    <td className="hide-sm">{PAY_METHODS[r.method] ?? r.method}</td>
                    <td className="num"><b>{tk(r.amount)}</b></td>
                    <td className="num hide-sm">{r.waiver ? tk(r.waiver) : "—"}</td>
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

async function GiftsTab({ from, to }: { from: string; to: string }) {
  const { docs, byBook, byRecipient } = await giftsReport(from, to);
  const t = docs.reduce((a, r) => ({ copies: a.copies + r.copies, mrp: a.mrp + r.mrp_value, cost: a.cost + r.cost_value }), { copies: 0, mrp: 0, cost: 0 });
  const maxBook = Math.max(1, ...byBook.map((b) => b.cost_value));
  return (
    <>
      <div className="stats">
        <div className="card stat"><div className="label"><Icon name="gift" size={15} />উপহারের উৎপাদন মূল্য</div><div className="value">{tk(t.cost)}</div><div className="foot">ছাপা-বাঁধাইয়ের আসল খরচ</div></div>
        <div className="card stat"><div className="label">মুদ্রিত মূল্যে</div><div className="value">{tk(t.mrp)}</div><div className="foot">বাজারমূল্য</div></div>
        <div className="card stat"><div className="label">উপহার দেওয়া কপি</div><div className="value">{num(t.copies)}</div><div className="foot">{num(docs.length)}টি উপহার চালান · {num(byRecipient.length)} প্রাপক</div></div>
      </div>
      {docs.length === 0 ? (
        <section className="card">
          <RangeForm r="gifts" from={from} to={to} />
          <Empty icon="gift" title="এই সময়ে কোনো উপহার নেই" action={<Link className="btn btn-primary" href="/documents/new?type=gift">উপহার লিখুন</Link>} />
        </section>
      ) : (
        <>
          <section className="card" style={{ marginBottom: 18 }}>
            <RangeForm r="gifts" from={from} to={to} />
            <div className="grid-2" style={{ padding: 18 }}>
              <div>
                <h3 style={{ marginBottom: 12 }}>বইভিত্তিক</h3>
                <div className="bars">
                  {byBook.map((b) => (
                    <Link key={b.id} href={`/books/${b.id}`} className="bar-row">
                      <div className="top"><span>{b.title}</span><span className="num">{tk(b.cost_value)}</span></div>
                      <div className="bar-track"><div className="bar-fill" style={{ width: `${(b.cost_value / maxBook) * 100}%` }} /></div>
                      <div className="meta small muted" style={{ marginTop: 4 }}>{num(b.copies)} কপি · মুদ্রিত মূল্যে {tk(b.mrp_value)}</div>
                    </Link>
                  ))}
                </div>
              </div>
              <div>
                <h3 style={{ marginBottom: 12 }}>প্রাপকভিত্তিক</h3>
                <table>
                  <thead><tr><th>প্রাপক</th><th className="num">কপি</th><th className="num">উৎপাদন মূল্য</th></tr></thead>
                  <tbody>
                    {byRecipient.map((r, i) => (
                      <tr key={r.id ?? `none-${i}`}>
                        <td>
                          {r.id ? <Link className="row-link" href={`/parties/${r.id}`}><span className="title">{r.name}</span></Link> : <span className="muted">প্রাপক নির্দিষ্ট নয়</span>}
                          <div className="meta">{r.kind ? PARTY_KINDS[r.kind] : ""}{r.gifts > 1 ? ` · ${num(r.gifts)} বার` : ""}</div>
                        </td>
                        <td className="num">{num(r.copies)}</td>
                        <td className="num"><b>{tk(r.cost_value)}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
          <section className="card">
            <div className="card-head"><h2>উপহার চালান</h2></div>
            <div className="table-wrap">
              <table className="responsive">
                <thead><tr><th>চালান</th><th>তারিখ</th><th>প্রাপক / কারণ</th><th className="num">কপি</th><th className="num">উৎপাদন মূল্য</th><th className="num">মুদ্রিত মূল্যে</th></tr></thead>
                <tbody>
                  {docs.map((r) => (
                    <tr key={r.id}>
                      <td><Link className="link mono" href={`/documents/${r.id}`}>{r.doc_no}</Link></td>
                      <td className="nowrap">{date(r.doc_date)}</td>
                      <td className="full">{r.recipient ?? "—"}{r.note && <div className="meta">{r.note}</div>}</td>
                      <td className="num">{num(r.copies)}</td>
                      <td className="num"><b>{tk(r.cost_value)}</b></td>
                      <td className="num hide-sm">{tk(r.mrp_value)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan={3}>মোট</td><td className="num">{num(t.copies)}</td><td className="num">{tk(t.cost)}</td><td className="num hide-sm">{tk(t.mrp)}</td></tr></tfoot>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

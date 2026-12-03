import Link from "next/link";
import { PrintButton } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { cashFlow } from "@/lib/cashflow";
import { sp, type SearchParams } from "@/lib/constants";
import { expenseRange } from "@/lib/expenses";
import { date, tk } from "@/lib/format";
import { getOrg } from "@/lib/org";

export const metadata = { title: "নগদ প্রবাহ বিবরণী" };

function presets() {
  const t = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
  const [y, m] = t.split("-").map(Number);
  const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1, mm = String(lm).padStart(2, "0");
  return [
    { label: "আজ", from: t, to: t },
    { label: "এ মাস", from: `${t.slice(0, 8)}01`, to: t },
    { label: "গত মাস", from: `${ly}-${mm}-01`, to: `${ly}-${mm}-${new Date(Date.UTC(ly, lm, 0)).getUTCDate()}` },
    { label: "এ বছর", from: `${y}-01-01`, to: t },
  ];
}

const signed = (n: number) => (n < 0 ? `(${tk(-n)})` : tk(n));

export default async function CashFlowPage({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const { from, to } = expenseRange(sp(s.from), sp(s.to));
  const [cf, org] = await Promise.all([cashFlow(from, to), getOrg()]);
  const cur = presets().find((p) => p.from === from && p.to === to)?.label;

  return (
    <>
      <PageHeader title="নগদ প্রবাহ বিবরণী" sub="Cash Flow Statement — কত টাকা এলো, কোথায় গেল, হাতে কত রইল"
        actions={<PrintButton />} />

      <div className="no-print" style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 16 }}>
        <nav className="tabs" aria-label="সময়">
          {presets().map((p) => (
            <Link key={p.label} href={`/cashflow?from=${p.from}&to=${p.to}`} aria-current={cur === p.label ? "page" : undefined}>{p.label}</Link>
          ))}
        </nav>
        <form className="toolbar" style={{ padding: 0 }}>
          <input className="input" type="date" name="from" defaultValue={from} aria-label="শুরুর তারিখ" />
          <input className="input" type="date" name="to" defaultValue={to} aria-label="শেষ তারিখ" />
          <button className="btn" type="submit">দেখুন</button>
        </form>
      </div>

      <div className="stats">
        <div className="card stat"><div className="label">শুরুর ব্যালান্স</div><div className="value">{signed(cf.opening)}</div><div className="foot">{date(from)}-এর আগে পর্যন্ত</div></div>
        <div className="card stat"><div className="label">মোট প্রাপ্তি</div><div className="value" style={{ color: "var(--ok)" }}>{tk(cf.total_in)}</div><div className="foot">আদায় ও নগদ বিক্রি</div></div>
        <div className="card stat"><div className="label">মোট প্রদান</div><div className="value" style={{ color: "var(--danger)" }}>{tk(cf.total_out)}</div><div className="foot">পরিশোধ {tk(cf.total_party_out)} · খরচ {tk(cf.total_expense)}</div></div>
        <div className="card stat"><div className="label">শেষ ব্যালান্স (হাতে)</div><div className="value">{signed(cf.closing)}</div><div className="foot">নিট পরিবর্তন {cf.net >= 0 ? "+" : "−"}{tk(Math.abs(cf.net))}</div></div>
      </div>

      <div className="grid-main">
        <section className="card invoice">
          <div className="card-head">
            <div>
              <h2>{org.displayName} — নগদ প্রবাহ বিবরণী</h2>
              <p>{date(from)} থেকে {date(to)}</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="cf-table">
              <tbody>
                <tr className="cf-strong"><td>শুরুর ব্যালান্স (ক্যাশ + মোবাইল + ব্যাংক)</td><td className="num">{signed(cf.opening)}</td></tr>

                <tr className="cf-head"><td colSpan={2}>ক. প্রাপ্তি (টাকা এলো)</td></tr>
                {cf.inflows.length === 0 ? <tr><td className="muted">এই সময়ে কোনো প্রাপ্তি নেই</td><td className="num">—</td></tr> : cf.inflows.map((l) => (
                  <tr key={l.key}><td className="cf-ind">{l.label} <span className="muted small">({l.count}টি)</span></td><td className="num">{tk(l.amount)}</td></tr>
                ))}
                <tr className="cf-sub"><td>মোট প্রাপ্তি</td><td className="num">{tk(cf.total_in)}</td></tr>

                <tr className="cf-head"><td colSpan={2}>খ. প্রদান (টাকা গেল)</td></tr>
                {cf.party_outflows.map((l) => (
                  <tr key={l.key}><td className="cf-ind">{l.label} <span className="muted small">({l.count}টি)</span></td><td className="num">({tk(l.amount)})</td></tr>
                ))}
                {cf.expense_outflows.length > 0 && <tr><td className="cf-ind" colSpan={2}><b>চলমান খরচ</b></td></tr>}
                {cf.expense_outflows.map((l) => (
                  <tr key={l.key}><td className="cf-ind2"><Link className="link" href={`/expenses?cat=${l.key.split(":")[1]}&from=${from}&to=${to}`}>{l.label}</Link> <span className="muted small">({l.count}টি)</span></td><td className="num">({tk(l.amount)})</td></tr>
                ))}
                {cf.total_out === 0 && <tr><td className="muted">এই সময়ে কোনো প্রদান নেই</td><td className="num">—</td></tr>}
                <tr className="cf-sub"><td>মোট প্রদান</td><td className="num">({tk(cf.total_out)})</td></tr>

                <tr className="cf-strong"><td>নিট নগদ প্রবাহ (ক − খ)</td><td className="num" style={{ color: cf.net >= 0 ? "var(--ok)" : "var(--danger)" }}>{signed(cf.net)}</td></tr>
                <tr className="cf-total"><td>শেষ ব্যালান্স — {date(to)}</td><td className="num">{signed(cf.closing)}</td></tr>
              </tbody>
            </table>
          </div>
          <div className="card-foot">
            <p className="hint" style={{ margin: 0 }}>
              শুধু আসল টাকার লেনদেন (আদায়, পরিশোধ, খরচ) ধরা হয়েছে। বাকিতে বিক্রি, উপহার
              {cf.non_cash.waiver > 0 && <> ও মওকুফ ({tk(cf.non_cash.waiver)})</>} — এগুলোতে টাকা হাতবদল হয় না, তাই এখানে নেই।
              শুরুর ব্যালান্স সিস্টেমে লেখা প্রথম লেনদেন থেকে হিসাব; সিস্টেম চালুর আগে হাতে যে টাকা ছিল তা এতে নেই। বন্ধনীতে (…) থাকা অঙ্ক = প্রদান।
            </p>
          </div>
        </section>

        <aside className="stack">
          <section className="card">
            <div className="card-head"><div><h2>কোথায় কত টাকা</h2><p>মাধ্যম অনুযায়ী শেষ ব্যালান্স</p></div></div>
            {cf.by_method.length === 0 ? <div className="card-body small muted">কোনো লেনদেন নেই।</div> : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>মাধ্যম</th><th className="num">এলো</th><th className="num">গেল</th><th className="num">শেষে</th></tr></thead>
                  <tbody>
                    {cf.by_method.map((m) => (
                      <tr key={m.method}>
                        <td>{m.label}{m.opening !== 0 && <div className="small muted">শুরুতে {signed(m.opening)}</div>}</td>
                        <td className="num">{tk(m.inflow)}</td>
                        <td className="num">{tk(m.outflow)}</td>
                        <td className="num"><b style={m.closing < 0 ? { color: "var(--danger)" } : undefined}>{signed(m.closing)}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {cf.by_method.some((m) => m.closing < 0) && (
              <div className="card-foot"><p className="hint" style={{ margin: 0, color: "var(--danger)" }}>
                কোনো মাধ্যমে ঋণাত্মক মানে সেখান থেকে যত টাকা গেছে, তত টাকা সিস্টেমে আসা লেখা নেই — যেমন ক্যাশ থেকে বিকাশে টাকা পাঠানো, বা সিস্টেম চালুর আগের টাকা।
              </p></div>
            )}
          </section>

          <section className="card">
            <div className="card-head"><div><h2>দিনভিত্তিক</h2><p>প্রতিদিনের প্রাপ্তি, প্রদান ও দিনশেষের ব্যালান্স</p></div></div>
            {cf.daily.length === 0 ? <div className="card-body small muted">এই সময়ে কোনো লেনদেন নেই।</div> : (
              <div className="table-wrap" style={{ maxHeight: 420, overflowY: "auto" }}>
                <table>
                  <thead><tr><th>তারিখ</th><th className="num">এলো</th><th className="num">গেল</th><th className="num">ব্যালান্স</th></tr></thead>
                  <tbody>
                    {cf.daily.map((d) => (
                      <tr key={d.date}>
                        <td className="nowrap">{date(d.date)}</td>
                        <td className="num" style={{ color: d.inflow ? "var(--ok)" : undefined }}>{d.inflow ? tk(d.inflow) : "—"}</td>
                        <td className="num" style={{ color: d.outflow ? "var(--danger)" : undefined }}>{d.outflow ? tk(d.outflow) : "—"}</td>
                        <td className="num"><b>{signed(d.balance)}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <p className="small muted no-print"><Icon name="arrow" size={14} /> বিস্তারিত দেখতে: <Link className="link" href="/payments">আদায় ও পরিশোধ</Link> · <Link className="link" href="/expenses">খরচ</Link></p>
        </aside>
      </div>
    </>
  );
}

import Link from "next/link";
import { AutoSubmitSelect } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader, Pager } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { date, tk } from "@/lib/format";
import { PAGE_SIZE, PAY_METHODS, sp, type SearchParams } from "@/lib/constants";
import { expenseCategories, expenseRange, expenseSummary, listExpenses } from "@/lib/expenses";

export const metadata = { title: "খরচ" };

/** দ্রুত সময় বাছাই: এ মাস, গত মাস, এ বছর */
function presets() {
  const t = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
  const [y, m] = t.split("-").map(Number);
  const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1;
  const lmS = String(lm).padStart(2, "0");
  const lastDay = new Date(Date.UTC(ly, lm, 0)).getUTCDate();
  return [
    { key: "month", label: "এ মাস", from: `${t.slice(0, 8)}01`, to: t },
    { key: "last", label: "গত মাস", from: `${ly}-${lmS}-01`, to: `${ly}-${lmS}-${lastDay}` },
    { key: "year", label: "এ বছর", from: `${y}-01-01`, to: t },
  ];
}

export default async function Expenses({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const s = await searchParams;
  const { from, to } = expenseRange(sp(s.from), sp(s.to));
  const cat = Number(sp(s.cat)) || null;
  const method = sp(s.method) in PAY_METHODS ? sp(s.method) : "";
  const q = sp(s.q);
  const page = Math.max(1, Number(sp(s.page)) || 1);

  const [list, sum, cats] = await Promise.all([
    listExpenses({ from, to, category: cat, method, q, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    expenseSummary(from, to),
    expenseCategories(true),
  ]);
  const rows = list.items;
  const f = { from, to, cat: cat ? String(cat) : "", method, q };
  const qs = (o: Record<string, string>) => {
    const u = new URLSearchParams({ ...f, ...o });
    for (const [k, v] of [...u.entries()]) if (!v) u.delete(k);
    return `/expenses?${u.toString()}`;
  };
  const p = sum.profit;
  const filtered = Boolean(cat || method || q);
  const saved = sp(s.saved), deleted = sp(s.deleted);
  const preset = presets().find((x) => x.from === from && x.to === to)?.key ?? "";

  return (
    <>
      <PageHeader
        title="খরচ"
        sub="অফিস ভাড়া, বেতন, কুরিয়ার, প্যাকেজিং — প্রতিদিনের চলমান খরচ খাত অনুযায়ী"
        actions={<>
          {isAdmin && <Link className="btn" href="/expenses/categories"><Icon name="layers" size={16} />খাত</Link>}
          <Link className="btn btn-primary" href="/expenses/new"><Icon name="plus" size={16} />নতুন খরচ</Link>
        </>}
      />
      {saved && <div className="alert alert-ok"><Icon name="check" size={17} /><span>খরচ <b className="mono">{saved}</b> সেভ হয়েছে।</span></div>}
      {deleted && <div className="alert alert-ok"><Icon name="check" size={17} /><span><b className="mono">{deleted}</b> মুছে ফেলা হয়েছে।</span></div>}

      <div style={{ marginBottom: 14, overflowX: "auto" }}>
        <nav className="tabs" aria-label="সময়">
          {presets().map((x) => (
            <Link key={x.key} href={qs({ from: x.from, to: x.to, page: "" })} aria-current={preset === x.key ? "page" : undefined}>{x.label}</Link>
          ))}
        </nav>
      </div>

      <div className="stats">
        <div className="card stat"><div className="label">মোট খরচ</div><div className="value">{tk(sum.total)}</div>
          <div className="foot">{date(from)} — {date(to)}</div></div>
        <div className="card stat"><div className="label">সবচেয়ে বেশি খরচের খাত</div>
          <div className="value" style={{ fontSize: 20 }}>{sum.by_category[0]?.name ?? "—"}</div>
          <div className="foot">{sum.by_category[0] ? `${tk(sum.by_category[0].amount)} · ${sum.by_category[0].share}%` : "এই সময়ে খরচ নেই"}</div></div>
        <div className="card stat"><div className="label">মোট লাভ (বিক্রি − উৎপাদন খরচ)</div><div className="value">{tk(p.gross_profit)}</div>
          <div className="foot">বিক্রি {tk(p.sales)}</div></div>
        <div className="card stat"><div className="label">{p.net_profit >= 0 ? "নিট লাভ" : "নিট ক্ষতি"}</div>
          <div className="value" style={{ color: p.net_profit >= 0 ? "var(--ok, inherit)" : "var(--danger)" }}>{tk(Math.abs(p.net_profit))}</div>
          <div className="foot">খরচ ও উপহার বাদে</div></div>
      </div>

      <div className="grid-main">
        <section className="card">
          <form className="toolbar" role="search">
            <input type="hidden" name="from" value={from} />
            <input type="hidden" name="to" value={to} />
            <div className="grow input-icon"><Icon name="search" size={16} /><input className="input" name="q" defaultValue={q} placeholder="EXP নং, কাকে, নোট বা ভাউচার" aria-label="খুঁজুন" /></div>
            <AutoSubmitSelect className="select" name="cat" defaultValue={cat ? String(cat) : ""} aria-label="খাত">
              <option value="">সব খাত</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}{c.active ? "" : " (বন্ধ)"}</option>)}
            </AutoSubmitSelect>
            <AutoSubmitSelect className="select" name="method" defaultValue={method} aria-label="মাধ্যম">
              <option value="">সব মাধ্যম</option>
              {Object.entries(PAY_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </AutoSubmitSelect>
            <input className="input" type="date" name="from" defaultValue={from} aria-label="শুরুর তারিখ" />
            <input className="input" type="date" name="to" defaultValue={to} aria-label="শেষ তারিখ" />
            <button className="btn" type="submit">ফিল্টার</button>
            {filtered && <Link className="btn btn-ghost" href={qs({ cat: "", method: "", q: "", page: "" })}>মুছুন</Link>}
          </form>
          {filtered && (
            <p className="small muted" style={{ padding: "0 16px 8px" }}>
              এই তালিকায় {list.total_count}টি খরচ · মোট <b>{tk(list.total_amount)}</b>
            </p>
          )}
          {rows.length === 0 ? (
            <Empty icon="receipt" title={filtered ? "এই ফিল্টারে কোনো খরচ নেই" : "এই সময়ে কোনো খরচ লেখা হয়নি"}
              action={<Link className="btn btn-primary" href="/expenses/new">খরচ লিখুন</Link>} />
          ) : (
            <div className="table-wrap">
              <table className="responsive">
                <thead><tr><th>নং</th><th>তারিখ</th><th>খাত</th><th>বিবরণ</th><th>মাধ্যম</th><th className="num">টাকা</th>{isAdmin && <th />}</tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className="mono nowrap">{r.exp_no}</td>
                      <td className="nowrap">{date(r.exp_date)}</td>
                      <td><Link className="link" href={qs({ cat: String(r.category_id), page: "" })}>{r.category}</Link></td>
                      <td className="full">
                        <span className="title">{r.paid_to || r.note || "—"}</span>
                        {r.paid_to && r.note && <div className="meta">{r.note}</div>}
                        {r.reference && <div className="meta mono">{r.reference}</div>}
                      </td>
                      <td className="hide-sm">{r.method_label}</td>
                      <td className="num"><b>{tk(r.amount)}</b></td>
                      {isAdmin && <td className="nowrap"><Link className="btn btn-sm btn-ghost" href={`/expenses/${r.id}/edit`} aria-label="এডিট"><Icon name="edit" size={15} /></Link></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager base="/expenses" params={f} page={page} total={list.total_count} size={PAGE_SIZE} />
        </section>

        <aside className="stack">
          <section className="card">
            <div className="card-head"><div><h2>খাতভিত্তিক খরচ</h2><p>খাতে চাপলে শুধু সেই খাতের খরচ দেখাবে</p></div></div>
            <div className="card-body">
              {sum.by_category.length === 0 ? <p className="small muted">এই সময়ে কোনো খরচ নেই।</p> : sum.by_category.map((c) => (
                <Link key={c.id} href={qs({ cat: String(c.id), page: "" })} style={{ display: "block", marginBottom: 10, color: "inherit", textDecoration: "none" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span>{c.name}</span><b className="nowrap">{tk(c.amount)}</b>
                  </div>
                  <div className="cat-bar"><span style={{ width: `${Math.max(2, c.share)}%` }} /></div>
                  <div className="small muted">{c.share}% · {c.count}টি খরচ</div>
                </Link>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="card-head"><div><h2>লাভ-ক্ষতি</h2><p>{date(from)} — {date(to)}</p></div></div>
            <div className="card-body">
              <div className="invoice-sum" style={{ width: "100%" }}>
                <div><span>বই বিক্রি (ফেরত বাদে)</span><span>{tk(p.sales)}</span></div>
                {p.charges !== 0 && <div><span>চালানের চার্জ − বিশেষ ছাড়</span><span>{p.charges > 0 ? "+" : ""}{tk(p.charges)}</span></div>}
                <div><span>বিক্রিত বইয়ের উৎপাদন খরচ</span><span>−{tk(p.cogs)}</span></div>
                <div style={{ fontWeight: 700 }}><span>মোট লাভ</span><span>{tk(p.gross_profit)}</span></div>
                <div><span>চলমান খরচ</span><span>−{tk(p.expenses)}</span></div>
                {p.gift_cost > 0 && <div><span>উপহারের বইয়ের উৎপাদন মূল্য</span><span>−{tk(p.gift_cost)}</span></div>}
                <div className="grand"><span>{p.net_profit >= 0 ? "নিট লাভ" : "নিট ক্ষতি"}</span><span>{tk(Math.abs(p.net_profit))}</span></div>
              </div>
              <p className="hint" style={{ marginTop: 10 }}>বিক্রি ধরা হয়েছে চালানের তারিখে (বাকিসহ)। মুদ্রণের খরচ বই বিক্রি হলে তবেই উৎপাদন খরচ হিসেবে বাদ যায়; অবিক্রীত বই স্টকে থাকে।</p>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

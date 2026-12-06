import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoSubmitSelect } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader, StockBadge, TypeBadge } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { sp, type SearchParams } from "@/lib/constants";
import { one } from "@/lib/db";
import { date, num, price, tk } from "@/lib/format";
import { getOrg } from "@/lib/org";
import { ALL_FROM, periodPresets, pickRange } from "@/lib/periods";
import { locationOptions } from "@/lib/queries";
import { bookStockHistory } from "@/lib/stock";

export const metadata = { title: "স্টকের বিবরণ" };

export default async function StockDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const s = await searchParams;
  // ডিফল্ট: শুরু থেকে পুরো ইতিহাস
  const { from, to } = pickRange(sp(s.from), sp(s.to), "all");
  const location = Number(sp(s.location)) || null;

  const [b, h, locations, org] = await Promise.all([
    one<{ id: number; title: string; author: string; isbn: string | null; mrp: number; cost: number; reorder_level: number; active: boolean; publisher: string | null; producer_id: number | null }>(
      `select b.id, b.title, b.author, b.isbn, b.mrp::float8 as mrp, b.cost::float8 as cost, b.reorder_level, b.active, p.name as publisher, b.producer_id
         from books b left join parties p on p.id = b.producer_id where b.id = $1`, [id]),
    bookStockHistory(id, from, to, location),
    locationOptions(),
    getOrg(),
  ]);
  if (!b) notFound();
  const base = { from, to, location: location ? String(location) : "" };
  const qs = (o: Record<string, string>) => {
    const u = new URLSearchParams({ ...base, ...o });
    for (const [k, v] of [...u.entries()]) if (!v) u.delete(k);
    return `/stock/${id}?${u}`;
  };
  const preset = periodPresets().find((p) => p.from === from && p.to === to)?.key;
  const allTime = from === ALL_FROM;
  const locName = locations.find((l) => l.id === location)?.name;

  return (
    <>
      <PageHeader
        crumbs={[{ href: "/stock", label: "স্টক" }]}
        title={<>{b.title} {!b.active && <span className="badge plain tone-neutral" style={{ verticalAlign: "middle" }}>আর্কাইভ</span>}</>}
        sub={`${b.author} · ${b.publisher ?? org.displayName} · মুদ্রিত মূল্য ${price(b.mrp)}${b.isbn ? ` · ISBN ${b.isbn}` : ""}`}
        actions={<>
          <Link className="btn" href={`/books/${id}`}><Icon name="book" size={16} />বইয়ের তথ্য</Link>
          <Link className="btn" href={`/documents/new?type=adjust&book=${id}`}><Icon name="scale" size={16} />সমন্বয়</Link>
          <Link className="btn btn-primary" href={`/documents/new?type=receive&book=${id}`}><Icon name="inbox" size={16} />মুদ্রণ গ্রহণ</Link>
        </>}
      />

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 14 }}>
        <nav className="tabs" aria-label="সময়">
          {periodPresets().map((p) => (
            <Link key={p.key} href={qs({ from: p.from, to: p.to })} aria-current={preset === p.key ? "page" : undefined}>{p.label}</Link>
          ))}
        </nav>
        <form className="toolbar" style={{ padding: 0 }}>
          <AutoSubmitSelect className="select" name="location" defaultValue={base.location} aria-label="লোকেশন">
            <option value="">সব লোকেশন</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </AutoSubmitSelect>
          <input className="input" type="date" name="from" defaultValue={from} aria-label="শুরুর তারিখ" />
          <input className="input" type="date" name="to" defaultValue={to} aria-label="শেষ তারিখ" />
          <button className="btn" type="submit">দেখুন</button>
        </form>
      </div>

      <div className="stats">
        <div className="card stat"><div className="label">শুরুর মজুদ</div><div className="value">{num(h.opening)}</div><div className="foot">{allTime ? "সিস্টেম চালুর সময়" : `${date(from)}-এর আগে`}</div></div>
        <div className="card stat"><div className="label">IN (এসেছে)</div><div className="value" style={{ color: "var(--ok)" }}>+{num(h.inflow)}</div><div className="foot">{num(h.moves.filter((m) => m.inflow).length)}টি লেনদেন</div></div>
        <div className="card stat"><div className="label">OUT (গেছে)</div><div className="value" style={{ color: "var(--danger)" }}>−{num(h.outflow)}</div><div className="foot">{num(h.moves.filter((m) => m.outflow).length)}টি লেনদেন</div></div>
        <div className="card stat"><div className="label">স্টক</div><div className="value">{num(h.closing)}</div>
          <div className="foot"><StockBadge qty={h.closing} reorder={b.reorder_level} /> {date(to)} পর্যন্ত{locName ? ` · ${locName}` : ""}</div></div>
        <div className="card stat"><div className="label">মজুদের মূল্য</div><div className="value">{tk(Math.max(0, h.closing) * b.cost)}</div><div className="foot">উৎপাদন খরচ {price(b.cost)} হারে</div></div>
      </div>

      {h.byLocation.length > 1 && !location && (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card-body">
            <div className="loc-grid">
              {h.byLocation.map((l) => (
                <Link key={l.id} className="loc-card" href={qs({ location: String(l.id) })} style={{ color: "inherit", textDecoration: "none" }}>
                  <div style={{ fontWeight: 600 }}>{l.name}</div>
                  <div className="q" style={{ color: l.qty < 0 ? "var(--danger)" : undefined }}>{num(l.qty)}</div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-head"><div><h2>IN / OUT ইতিহাস</h2><p>রেফারেন্সে চাপলে চালানটি খুলবে · {num(h.moves.length)}টি লেনদেন</p></div></div>
        {h.moves.length === 0 && h.opening === 0 ? <Empty icon="file" title="এই সময়ে কোনো লেনদেন নেই" /> : (
          <div className="table-wrap">
            <table className="responsive">
              <thead><tr><th>তারিখ</th><th>রেফারেন্স</th><th>ধরন</th><th>পার্টি / বিবরণ</th><th>লোকেশন</th><th className="num">IN</th><th className="num">OUT</th><th className="num">ব্যালান্স</th></tr></thead>
              <tbody>
                <tr style={{ background: "var(--surface-2)" }}>
                  <td className="nowrap">{allTime ? "—" : date(from)}</td>
                  <td colSpan={4}><b>শুরুর মজুদ</b></td>
                  <td className="num">—</td><td className="num">—</td>
                  <td className="num"><b>{num(h.opening)}</b></td>
                </tr>
                {h.moves.map((m, i) => (
                  <tr key={`${m.document_id}-${i}`}>
                    <td className="nowrap">{date(m.doc_date)}</td>
                    <td><Link className="link mono" href={`/documents/${m.document_id}`}>{m.doc_no}</Link></td>
                    <td><TypeBadge type={m.type} /></td>
                    <td className="full">
                      {m.party_id ? <Link className="link" href={`/parties/${m.party_id}`}>{m.party}</Link> : m.party ?? (m.type === "adjust" ? "স্টক সমন্বয়" : "—")}
                      {m.note && <div className="meta">{m.note}</div>}
                    </td>
                    <td className="hide-sm">{m.location ?? <>{m.from_location} → {m.to_location}</>}</td>
                    <td className="num" style={{ color: m.inflow ? "var(--ok)" : "var(--text-3)", fontWeight: m.inflow ? 600 : 400 }}>{m.inflow ? `+${num(m.inflow)}` : "—"}</td>
                    <td className="num" style={{ color: m.outflow ? "var(--danger)" : "var(--text-3)", fontWeight: m.outflow ? 600 : 400 }}>{m.outflow ? `−${num(m.outflow)}` : "—"}</td>
                    <td className="num"><b>{num(m.balance)}</b></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td colSpan={5}>মোট · শেষ মজুদ</td><td className="num">+{num(h.inflow)}</td><td className="num">−{num(h.outflow)}</td><td className="num">{num(h.closing)}</td></tr>
              </tfoot>
            </table>
          </div>
        )}
        {!location && h.moves.some((m) => m.type === "transfer") && (
          <div className="card-foot"><p className="hint" style={{ margin: 0 }}>ট্রান্সফারে মোট মজুদ বদলায় না, তাই সব লোকেশন একসাথে দেখালে IN/OUT ফাঁকা। নির্দিষ্ট লোকেশন বাছলে সেখানে আসা/যাওয়া দেখাবে।</p></div>
        )}
      </section>
    </>
  );
}

import Link from "next/link";
import { AutoSubmitSelect } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader, Pager } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { PAGE_SIZE, sp, type SearchParams } from "@/lib/constants";
import { date, num, price, tk } from "@/lib/format";
import { getOrg } from "@/lib/org";
import { ALL_FROM, periodPresets, pickRange } from "@/lib/periods";
import { locationOptions, producerOptions } from "@/lib/queries";
import { stockList } from "@/lib/stock";

export const metadata = { title: "স্টক" };

const STATUS: Record<string, { label: string; tone: string }> = {
  out: { label: "স্টক শেষ", tone: "tone-danger" },
  low: { label: "কম স্টক", tone: "tone-warn" },
  ok: { label: "মজুদ আছে", tone: "tone-in" },
};

export default async function Stock({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const { from, to } = pickRange(sp(s.from), sp(s.to), "month");
  const location = Number(sp(s.location)) || null;
  const producer = Number(sp(s.producer)) || null;
  const f = { from, to, location: location ? String(location) : "", producer: producer ? String(producer) : "", q: sp(s.q), status: sp(s.status), show: sp(s.show) };
  const page = Math.max(1, Number(sp(s.page)) || 1);

  const [{ rows, totals: t }, locations, producers, org] = await Promise.all([
    stockList({ from, to, location, producer, q: f.q, status: f.status, showAll: f.show === "all", limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    locationOptions(), producerOptions(), getOrg(),
  ]);
  const qs = (o: Record<string, string>) => {
    const u = new URLSearchParams({ ...f, ...o });
    for (const [k, v] of [...u.entries()]) if (!v) u.delete(k);
    return `/stock?${u}`;
  };
  const preset = periodPresets().find((p) => p.from === from && p.to === to)?.key;
  const allTime = from === ALL_FROM;
  const locName = locations.find((l) => l.id === location)?.name;
  const filtered = Boolean(f.q || f.status || f.producer || f.show);

  return (
    <>
      <PageHeader
        title="স্টক"
        sub={`${allTime ? "শুরু থেকে" : `${date(from)} — ${date(to)}`}${locName ? ` · ${locName}` : " · সব লোকেশন"} · বইয়ে চাপলে পুরো IN/OUT ইতিহাস`}
        actions={<>
          <Link className="btn" href="/reports?r=stock"><Icon name="chart" size={16} />লোকেশনভিত্তিক রিপোর্ট</Link>
          <Link className="btn btn-primary" href="/documents/new?type=receive"><Icon name="inbox" size={16} />মুদ্রণ গ্রহণ</Link>
        </>}
      />

      <div style={{ marginBottom: 14, overflowX: "auto" }}>
        <nav className="tabs" aria-label="সময়">
          {periodPresets().map((p) => (
            <Link key={p.key} href={qs({ from: p.from, to: p.to, page: "" })} aria-current={preset === p.key ? "page" : undefined}>{p.label}</Link>
          ))}
        </nav>
      </div>

      <div className="stats">
        <div className="card stat"><div className="label">শুরুর মজুদ</div><div className="value">{num(t.initial)}</div><div className="foot">{allTime ? "—" : `${date(from)}-এর আগে`}</div></div>
        <div className="card stat"><div className="label">IN (এসেছে)</div><div className="value" style={{ color: "var(--ok)" }}>+{num(t.inflow)}</div><div className="foot">মুদ্রণ গ্রহণ, ফেরত, সমন্বয়</div></div>
        <div className="card stat"><div className="label">OUT (গেছে)</div><div className="value" style={{ color: "var(--danger)" }}>−{num(t.outflow)}</div><div className="foot">বিক্রয়, উপহার, সমন্বয়</div></div>
        <div className="card stat"><div className="label">বর্তমান মজুদ</div><div className="value">{num(t.closing)}</div><div className="foot">{date(to)} পর্যন্ত · {num(t.titles)}টি টাইটেল</div></div>
        <div className="card stat"><div className="label">মজুদের মূল্য</div><div className="value">{tk(t.value)}</div><div className="foot">উৎপাদন খরচে · মুদ্রিত মূল্যে {tk(t.mrp_value)}</div></div>
        <div className="card stat"><div className="label">মনোযোগ দরকার</div><div className="value" style={{ color: t.out + t.low ? "var(--danger)" : undefined }}>{num(t.out + t.low)}</div>
          <div className="foot"><Link className="link" href={qs({ status: "out", page: "" })}>শেষ {num(t.out)}</Link> · <Link className="link" href={qs({ status: "low", page: "" })}>কম {num(t.low)}</Link></div></div>
      </div>

      <section className="card">
        <form className="toolbar" role="search">
          <input type="hidden" name="from" value={from} />
          <input type="hidden" name="to" value={to} />
          <div className="grow input-icon"><Icon name="search" size={16} /><input className="input" name="q" defaultValue={f.q} placeholder="বইয়ের নাম, লেখক বা ISBN" aria-label="খুঁজুন" /></div>
          <AutoSubmitSelect className="select" name="location" defaultValue={f.location} aria-label="লোকেশন">
            <option value="">সব লোকেশন</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </AutoSubmitSelect>
          {producers.length > 0 && (
            <AutoSubmitSelect className="select" name="producer" defaultValue={f.producer} aria-label="প্রকাশনী">
              <option value="">সব প্রকাশনী</option>
              {producers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </AutoSubmitSelect>
          )}
          <AutoSubmitSelect className="select" name="status" defaultValue={f.status} aria-label="অবস্থা">
            <option value="">সব অবস্থা</option>
            <option value="ok">মজুদ আছে</option>
            <option value="low">কম স্টক</option>
            <option value="out">স্টক শেষ</option>
          </AutoSubmitSelect>
          <AutoSubmitSelect className="select" name="show" defaultValue={f.show} aria-label="সক্রিয়">
            <option value="">সক্রিয় বই</option>
            <option value="all">আর্কাইভসহ</option>
          </AutoSubmitSelect>
          <input className="input" type="date" name="from" defaultValue={from} aria-label="শুরুর তারিখ" />
          <input className="input" type="date" name="to" defaultValue={to} aria-label="শেষ তারিখ" />
          <button className="btn" type="submit">দেখুন</button>
          {filtered && <Link className="btn btn-ghost" href={qs({ q: "", status: "", producer: "", show: "", page: "" })}>মুছুন</Link>}
        </form>

        {rows.length === 0 ? <Empty icon="book" title={filtered ? "এই ফিল্টারে কোনো বই নেই" : "এখনো কোনো বই নেই"} /> : (
          <div className="table-wrap">
            <table className="responsive">
              <thead>
                <tr><th>বইয়ের নাম</th><th>প্রকাশনী</th><th className="num">মুদ্রিত মূল্য</th><th className="num">শুরুর মজুদ</th><th className="num">IN</th><th className="num">OUT</th><th className="num">স্টক</th><th>অবস্থা</th></tr>
              </thead>
              <tbody>
                {rows.map((b) => {
                  const st = STATUS[b.status];
                  const href = `/stock/${b.id}${location ? `?location=${location}` : ""}`;
                  return (
                    <tr key={b.id}>
                      <td className="full">
                        <Link className="row-link" href={href}>
                          <div className="title">{b.title}{!b.active && <span className="badge plain tone-neutral" style={{ marginLeft: 8 }}>আর্কাইভ</span>}</div>
                          <div className="meta">{b.author}{b.isbn ? ` · ${b.isbn}` : ""}</div>
                        </Link>
                      </td>
                      <td className="hide-sm">{b.publisher ?? org.displayName}</td>
                      <td className="num hide-sm">{price(b.mrp)}</td>
                      <td className="num">{num(b.initial)}</td>
                      <td className="num" style={{ color: b.inflow ? "var(--ok)" : "var(--text-3)" }}>{b.inflow ? `+${num(b.inflow)}` : "0"}</td>
                      <td className="num" style={{ color: b.outflow ? "var(--danger)" : "var(--text-3)" }}>{b.outflow ? `−${num(b.outflow)}` : "0"}</td>
                      <td className="num"><b>{num(b.closing)}</b></td>
                      <td><span className={`badge plain ${st.tone}`}>{st.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>মোট ({num(t.titles)}টি বই{t.titles > rows.length ? `, এই পাতায় ${num(rows.length)}টি` : ""})</td>
                  <td className="num">{num(t.initial)}</td><td className="num">+{num(t.inflow)}</td><td className="num">−{num(t.outflow)}</td><td className="num">{num(t.closing)}</td><td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <Pager base="/stock" params={f} page={page} total={t.titles} size={PAGE_SIZE} />
      </section>
      <p className="hint" style={{ marginTop: 10 }}>
        শুরুর মজুদ = বাছাই করা সময়ের আগের দিন পর্যন্ত মজুদ। {location ? "এই লোকেশনে আসা/যাওয়া ট্রান্সফারও IN/OUT-এ ধরা হয়েছে।" : "সব লোকেশন একসাথে দেখালে গুদাম থেকে গুদামে ট্রান্সফার IN/OUT-এ ধরা হয় না, কারণ মোট মজুদ তাতে বদলায় না।"}
      </p>
    </>
  );
}

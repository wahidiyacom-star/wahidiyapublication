import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader, TypeBadge } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { date, monthName, num, tk } from "@/lib/format";
import { listDocuments } from "@/lib/queries";
import { LOCATION_KINDS } from "@/lib/constants";

export const metadata = { title: "ড্যাশবোর্ড" };

export default async function Dashboard() {
  const user = await requireUser();
  const [kpi, months, low, top, locs, recent, money] = await Promise.all([
    query<{ titles: number; copies: number; cost_value: number; mrp_value: number; low_count: number }>(`
      select (select count(*)::int from books where active) as titles,
             coalesce((select sum(qty) from stock_balance), 0)::int as copies,
             coalesce((select sum(s.qty * b.cost) from stock_balance s join books b on b.id = s.book_id where s.qty > 0), 0)::float8 as cost_value,
             coalesce((select sum(s.qty * b.mrp)  from stock_balance s join books b on b.id = s.book_id where s.qty > 0), 0)::float8 as mrp_value,
             (select count(*)::int from (
                select b.id from books b left join stock_balance s on s.book_id = b.id
                 where b.active and b.reorder_level > 0
                 group by b.id having coalesce(sum(s.qty), 0) <= b.reorder_level) x) as low_count`),
    query<{ m: string; sold: number; value: number; printed: number }>(`
      select to_char(date_trunc('month', d.doc_date), 'YYYY-MM') as m,
             sum(case d.type when 'dispatch' then l.qty when 'return' then -l.qty else 0 end)::int as sold,
             sum((case d.type when 'dispatch' then 1 when 'return' then -1 else 0 end)
                 * l.qty * l.sale_price)::float8 as value,
             sum(case when d.type = 'receive' then l.qty else 0 end)::int as printed
        from documents d join document_lines l on l.document_id = d.id
       where d.status = 'posted'
         and d.doc_date >= (date_trunc('month', now() at time zone 'Asia/Dhaka') - interval '5 months')::date
       group by 1 order by 1`),
    query<{ id: number; title: string; author: string; reorder_level: number; qty: number }>(`
      select b.id, b.title, b.author, b.reorder_level, coalesce(sum(s.qty), 0)::int as qty
        from books b left join stock_balance s on s.book_id = b.id
       where b.active and b.reorder_level > 0
       group by b.id
      having coalesce(sum(s.qty), 0) <= b.reorder_level
       order by coalesce(sum(s.qty), 0)::float / b.reorder_level, b.title
       limit 7`),
    query<{ id: number; title: string; author: string; net: number }>(`
      select b.id, b.title, b.author,
             sum(case when d.type = 'dispatch' then l.qty else -l.qty end)::int as net
        from documents d join document_lines l on l.document_id = d.id join books b on b.id = l.book_id
       where d.status = 'posted' and d.type in ('dispatch','return')
         and d.doc_date >= (now() at time zone 'Asia/Dhaka')::date - 90
       group by b.id
      having sum(case when d.type = 'dispatch' then l.qty else -l.qty end) > 0
       order by net desc limit 6`),
    query<{ id: number; name: string; kind: string; copies: number; value: number; titles: number }>(`
      select lo.id, lo.name, lo.kind,
             coalesce(sum(s.qty), 0)::int as copies,
             coalesce(sum(s.qty * b.cost), 0)::float8 as value,
             (count(*) filter (where s.qty > 0))::int as titles
        from locations lo
        left join stock_balance s on s.location_id = lo.id
        left join books b on b.id = s.book_id
       where lo.active group by lo.id order by copies desc`),
    listDocuments({ limit: 7, offset: 0 }),
    query<{ receivable: number; payable: number; month_in: number; due_parties: number }>(`
      select coalesce(sum(balance) filter (where balance > 0), 0)::float8 as receivable,
             coalesce(-sum(balance) filter (where balance < 0), 0)::float8 as payable,
             (count(*) filter (where balance > 0))::int as due_parties,
             (select coalesce(sum(amount), 0) from payments
               where direction = 'in' and pay_date >= date_trunc('month', now() at time zone 'Asia/Dhaka')::date)::float8 as month_in
        from party_balances`),
  ]);
  const m = money[0];

  const k = kpi[0];
  // গত ৬ মাস, ফাঁকা মাসগুলো শূন্য দিয়ে
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Dhaka" }));
  const series = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const r = months.find((m) => m.m === key);
    return { key, label: monthName(`${key}-01`), sold: r?.sold ?? 0, value: r?.value ?? 0, printed: r?.printed ?? 0 };
  });
  const cur = series[5], prev = series[4];
  const change = prev.value > 0 ? Math.round(((cur.value - prev.value) / prev.value) * 100) : null;
  const maxVal = Math.max(1, ...series.map((s) => s.value));
  const maxTop = Math.max(1, ...top.map((t) => t.net));
  const maxLoc = Math.max(1, ...locs.map((l) => l.copies));
  const hour = now.getHours();
  const greet = hour < 12 ? "শুভ সকাল" : hour < 17 ? "শুভ দুপুর" : "শুভ সন্ধ্যা";

  return (
    <>
      <PageHeader
        title={`${greet}, ${user.name.split(" ")[0]}`}
        sub={<>এ মাসে নিট <b>{num(cur.sold)}</b> কপি বিক্রি হয়েছে{k.low_count > 0 ? <> · <b>{num(k.low_count)}</b>টি বই রি-অর্ডার লেভেলে</> : null}।</>}
        actions={<>
          <Link className="btn" href="/payments/new?dir=in"><Icon name="wallet" size={16} />আদায়</Link>
          <Link className="btn" href="/documents/new?type=receive"><Icon name="inbox" size={16} />মুদ্রণ গ্রহণ</Link>
          <Link className="btn btn-primary" href="/documents/new?type=dispatch"><Icon name="plus" size={16} />নতুন বিক্রয় চালান</Link>
        </>}
      />

      <div className="stats">
        <div className="card stat">
          <div className="label"><Icon name="layers" size={15} />স্টকে মোট কপি</div>
          <div className="value">{num(k.copies)}</div>
          <div className="foot">{num(k.titles)}টি টাইটেল</div>
        </div>
        <div className="card stat">
          <div className="label"><Icon name="wallet" size={15} />স্টকের মূল্য (উৎপাদন খরচে)</div>
          <div className="value">{tk(k.cost_value)}</div>
          <div className="foot">মুদ্রিত মূল্যে {tk(k.mrp_value)}</div>
        </div>
        <div className="card stat">
          <div className="label"><Icon name="send" size={15} />এ মাসের নিট বিক্রয়</div>
          <div className="value">{tk(cur.value)}</div>
          <div className="foot">
            {change === null ? "গত মাসে বিক্রয় নেই" : (
              <span style={{ color: change >= 0 ? "var(--ok)" : "var(--danger)", fontWeight: 600 }}>
                {change >= 0 ? "▲" : "▼"} {Math.abs(change)}% গত মাসের তুলনায়
              </span>
            )}
          </div>
        </div>
        <div className="card stat">
          <div className="label"><Icon name="wallet" size={15} />বাজারে পাওনা</div>
          <div className="value">{tk(m?.receivable)}</div>
          <div className="foot">{num(m?.due_parties ?? 0)} পার্টির কাছে · এ মাসে আদায় {tk(m?.month_in)} · <Link className="link" href="/reports?r=dues">তালিকা</Link></div>
        </div>
        <div className="card stat">
          <div className="label"><Icon name="send" size={15} />দেনা (প্রেস ও উৎপাদক)</div>
          <div className="value">{tk(m?.payable)}</div>
          <div className="foot"><Link className="link" href="/payments/new?dir=out">পরিশোধ লিখুন →</Link></div>
        </div>
        <div className={`card stat ${k.low_count > 0 ? "is-alert" : ""}`}>
          <div className="label"><Icon name="alert" size={15} />রি-অর্ডার দরকার</div>
          <div className="value">{num(k.low_count)}</div>
          <div className="foot"><Link className="link" href="/books?stock=low">তালিকা দেখুন →</Link></div>
        </div>
      </div>

      <div className="grid-main" style={{ marginBottom: 18 }}>
        <section className="card">
          <div className="card-head">
            <div><h2>মাসভিত্তিক নিট বিক্রয়</h2><p>বিক্রয় চালান থেকে ফেরত বাদ দিয়ে, ছাড়ের পর</p></div>
          </div>
          <div className="card-body">
            <div className="cols" role="img" aria-label="গত ছয় মাসের নিট বিক্রয়">
              {series.map((s, i) => (
                <div className="col" key={s.key}>
                  <div className={`bar ${i === 5 ? "cur" : ""}`} style={{ height: `${(Math.max(0, s.value) / maxVal) * 100}%` }}>
                    <span>{s.value >= 100000 ? `${(s.value / 100000).toFixed(1)}L` : s.value >= 1000 ? `${Math.round(s.value / 1000)}K` : Math.round(s.value)}</span>
                  </div>
                  <small>{s.label}</small>
                </div>
              ))}
            </div>
            <div className="table-wrap" style={{ marginTop: 16 }}>
              <table>
                <thead><tr><th>মাস</th><th className="num">মুদ্রণ গ্রহণ</th><th className="num">নিট বিক্রি (কপি)</th><th className="num">নিট বিক্রয়</th></tr></thead>
                <tbody>
                  {series.slice().reverse().slice(0, 3).map((s) => (
                    <tr key={s.key}><td>{s.label} {s.key.slice(0, 4)}</td><td className="num">{num(s.printed)}</td><td className="num">{num(s.sold)}</td><td className="num">{tk(s.value)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><div><h2>রি-অর্ডার দরকার</h2><p>মোট স্টক রি-অর্ডার লেভেলে বা নিচে</p></div></div>
          {low.length === 0 ? (
            <Empty icon="check" title="সব বইয়ের স্টক ঠিক আছে">কোনো বই রি-অর্ডার লেভেলে নামেনি।</Empty>
          ) : (
            <table>
              <tbody>
                {low.map((b) => (
                  <tr key={b.id}>
                    <td><Link className="row-link" href={`/books/${b.id}`}><div className="title">{b.title}</div><div className="meta">{b.author}</div></Link></td>
                    <td className="num">
                      <b style={{ color: b.qty <= 0 ? "var(--danger)" : "var(--warn)" }}>{num(b.qty)}</b>
                      <div className="meta">লেভেল {num(b.reorder_level)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <div className="grid-2" style={{ marginBottom: 18 }}>
        <section className="card">
          <div className="card-head"><div><h2>সর্বাধিক বিক্রীত বই</h2><p>গত ৯০ দিন, নিট কপি</p></div></div>
          <div className="card-body">
            {top.length === 0 ? <Empty icon="chart" title="এখনো বিক্রয় নেই" /> : (
              <div className="bars">
                {top.map((t) => (
                  <Link key={t.id} href={`/books/${t.id}`} className="bar-row">
                    <div className="top"><span>{t.title}</span><span className="num">{num(t.net)} কপি</span></div>
                    <div className="bar-track"><div className="bar-fill" style={{ width: `${(t.net / maxTop) * 100}%` }} /></div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>
        <section className="card">
          <div className="card-head"><div><h2>লোকেশনভিত্তিক স্টক</h2><p>কপি সংখ্যা ও উৎপাদন খরচে মূল্য</p></div></div>
          <div className="card-body">
            {locs.length === 0 ? (
              <Empty icon="pin" title="কোনো লোকেশন নেই" action={<Link className="btn btn-primary" href="/locations">লোকেশন যোগ করুন</Link>} />
            ) : (
              <div className="bars">
                {locs.map((l) => (
                  <div key={l.id} className="bar-row">
                    <div className="top"><span>{l.name} <span className="muted small">· {LOCATION_KINDS[l.kind]}</span></span><span className="num">{num(l.copies)} কপি</span></div>
                    <div className="bar-track"><div className="bar-fill alt" style={{ width: `${(Math.max(0, l.copies) / maxLoc) * 100}%` }} /></div>
                    <div className="meta small muted" style={{ marginTop: 4 }}>{num(l.titles)}টি টাইটেল · {tk(l.value)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2>সাম্প্রতিক চালান</h2>
          <Link className="btn btn-sm btn-ghost" href="/documents">সব দেখুন <Icon name="arrow" size={14} /></Link>
        </div>
        {recent.rows.length === 0 ? (
          <Empty icon="file" title="এখনো কোনো চালান নেই" action={<Link className="btn btn-primary" href="/documents/new?type=receive">প্রথম মুদ্রণ গ্রহণ লিখুন</Link>}>
            প্রথমে বই ও লোকেশন যোগ করে মুদ্রিত কপি গুদামে তুলুন।
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="responsive">
              <thead><tr><th>নম্বর</th><th>তারিখ</th><th>ধরন</th><th>পার্টি / লোকেশন</th><th className="num">কপি</th><th className="num">মূল্য</th></tr></thead>
              <tbody>
                {recent.rows.map((d) => (
                  <tr key={d.id} className={d.status === "void" ? "is-void" : ""}>
                    <td><Link className="link mono strike" href={`/documents/${d.id}`}>{d.doc_no}</Link></td>
                    <td className="nowrap hide-sm">{date(d.doc_date)}</td>
                    <td><TypeBadge type={d.type} /></td>
                    <td className="full">{d.party ?? [d.from_name, d.to_name].filter(Boolean).join(" → ")}</td>
                    <td className="num">{num(d.copies)}</td>
                    <td className="num hide-sm">{d.amount ? tk(d.amount) : "—"}</td>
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

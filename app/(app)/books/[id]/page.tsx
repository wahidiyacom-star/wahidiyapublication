import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { PageHeader, StockBadge } from "@/components/ui";
import { deleteBook, setBookActive } from "@/lib/actions/books";
import { requireUser } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { num, price, tk } from "@/lib/format";
import { LOCATION_KINDS, sp, type SearchParams } from "@/lib/constants";

export const metadata = { title: "বইয়ের বিবরণ" };

export default async function BookPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const user = await requireUser();
  const id = Number((await params).id);
  const err = sp((await searchParams).err);
  if (!Number.isInteger(id)) notFound();
  const [b, stock, totals] = await Promise.all([
    one(`select b.*, b.mrp::float8 as mrp, b.cost::float8 as cost, b.sale_rate::float8 as sale_rate,
                b.sale_discount::float8 as sale_discount,
                b.wholesale_rate::float8 as wholesale_rate, b.wholesale_discount::float8 as wholesale_discount, p.name as producer_name
           from books b left join parties p on p.id = b.producer_id where b.id = $1`, [id]),
    query<{ id: number; name: string; kind: string; qty: number }>(
      `select lo.id, lo.name, lo.kind, coalesce(s.qty, 0)::int as qty
         from locations lo left join stock_balance s on s.location_id = lo.id and s.book_id = $1
        where lo.active or coalesce(s.qty, 0) <> 0 order by lo.name`, [id]),
    one<{ received: number; sold: number; returned: number; adjusted: number; revenue: number }>(
      `select coalesce(sum(l.qty) filter (where d.type = 'receive'), 0)::int as received,
              coalesce(sum(l.qty) filter (where d.type = 'dispatch'), 0)::int as sold,
              coalesce(sum(l.qty) filter (where d.type = 'return'), 0)::int as returned,
              coalesce(sum(l.qty) filter (where d.type = 'adjust'), 0)::int as adjusted,
              coalesce(sum((case when d.type = 'dispatch' then 1 else -1 end) * l.qty * l.sale_price)
                       filter (where d.type in ('dispatch','return')), 0)::float8 as revenue
         from document_lines l join documents d on d.id = l.document_id
        where l.book_id = $1 and d.status = 'posted'`, [id]),
  ]);
  if (!b) notFound();
  const total = stock.reduce((a, s) => a + s.qty, 0);
  const t = totals!;

  return (
    <>
      <PageHeader
        crumbs={[{ href: "/books", label: "বই (আইটেম)" }]}
        title={<>{b.title} {!b.active && <span className="badge plain tone-neutral" style={{ verticalAlign: "middle" }}>আর্কাইভ</span>}</>}
        sub={`${b.author}${b.translator ? ` · ${b.translator}` : ""}${b.edition ? ` · ${b.edition}` : ""}`}
        actions={<>
          <Link className="btn" href={`/books/${id}/edit`}><Icon name="edit" size={16} />এডিট</Link>
          <Link className="btn btn-primary" href={`/documents/new?type=receive&book=${id}`}><Icon name="inbox" size={16} />মুদ্রণ গ্রহণ</Link>
        </>}
      />
      {err === "used" && <div className="alert alert-warn"><Icon name="alert" size={17} />এই বইয়ের চালান আছে, তাই মোছা যাবে না। এর বদলে আর্কাইভ করুন — তালিকা ও চালানের বই-বাছাই থেকে সরে যাবে, হিসাব থেকে যাবে।</div>}

      <div className="stats">
        <div className="card stat"><div className="label">মোট মজুদ</div><div className="value">{num(total)}</div><div className="foot"><StockBadge qty={total} reorder={b.reorder_level} /> লেভেল {num(b.reorder_level)}</div></div>
        <div className="card stat"><div className="label">মোট মুদ্রণ গ্রহণ</div><div className="value">{num(t.received)}</div><div className="foot">সমন্বয় {t.adjusted > 0 ? "+" : ""}{num(t.adjusted)}</div></div>
        <div className="card stat"><div className="label">নিট বিক্রি</div><div className="value">{num(t.sold - t.returned)}</div><div className="foot">প্রেরণ {num(t.sold)} · ফেরত {num(t.returned)}</div></div>
        <div className="card stat"><div className="label">নিট বিক্রয় মূল্য</div><div className="value">{tk(t.revenue)}</div><div className="foot">ছাড়ের পর</div></div>
      </div>

      <div className="grid-main">
        <div className="stack">
          <section className="card">
            <div className="card-head"><div><h2>স্টক ও IN/OUT ইতিহাস</h2><p>লোকেশনভিত্তিক মজুদ ও প্রতিটি লেনদেন</p></div></div>
            <div className="card-body">
              <div className="loc-grid">
                {stock.filter((x) => x.qty !== 0).map((x) => (
                  <div className="loc-card" key={x.id}>
                    <div className="small muted">{LOCATION_KINDS[x.kind]}</div>
                    <div style={{ fontWeight: 600 }}>{x.name}</div>
                    <div className="q" style={{ color: x.qty < 0 ? "var(--danger)" : undefined }}>{num(x.qty)}</div>
                  </div>
                ))}
              </div>
              <Link className="btn btn-primary" style={{ marginTop: 12 }} href={`/stock/${id}`}><Icon name="layers" size={16} />পুরো IN/OUT ইতিহাস দেখুন</Link>
            </div>
          </section>
        </div>

        <aside className="stack">
          <section className="card">
            <div className="card-head"><h2>তথ্য</h2></div>
            <div className="card-body">
              <dl className="dl">
                <dt>উৎপাদক</dt><dd>{b.producer_id ? <Link className="link" href={`/parties/${b.producer_id}`}>{b.producer_name}</Link> : "নিজস্ব প্রকাশনা"}</dd>
                <dt>ISBN</dt><dd className="mono">{b.isbn ?? "—"}</dd>
                <dt>ক্যাটাগরি</dt><dd>{b.category ?? "—"}</dd>
                <dt>বাঁধাই</dt><dd>{b.format}</dd>
                <dt>পৃষ্ঠা</dt><dd>{b.pages ? num(b.pages) : "—"}</dd>
                <dt>প্রকাশ</dt><dd>{b.pub_year ?? "—"}</dd>
                <dt>মুদ্রিত মূল্য</dt><dd>{price(b.mrp)}</dd>
                <dt>খুচরা দর</dt><dd>{price(b.sale_rate)}{b.sale_discount ? <span className="muted"> ({b.sale_discount}% কমিশন)</span> : null}</dd>
                <dt>পাইকারী দর</dt><dd>{price(b.wholesale_rate)}{b.wholesale_discount ? <span className="muted"> ({b.wholesale_discount}% কমিশন)</span> : null}</dd>
                <dt>উৎপাদন খরচ</dt><dd>{price(b.cost)}</dd>
                <dt>মজুদের মূল্য</dt><dd>{tk(Math.max(0, total) * b.cost)}</dd>
              </dl>
            </div>
          </section>
          <section className="card">
            <div className="card-head"><h2>দ্রুত কাজ</h2></div>
            <div className="card-body stack" style={{ gap: 8 }}>
              <Link className="btn btn-block" href={`/documents/new?type=dispatch&book=${id}`}><Icon name="send" size={16} />বিক্রয় চালান</Link>
              <Link className="btn btn-block" href={`/documents/new?type=transfer&book=${id}`}><Icon name="repeat" size={16} />ট্রান্সফার</Link>
              <Link className="btn btn-block" href={`/documents/new?type=adjust&book=${id}`}><Icon name="scale" size={16} />স্টক সমন্বয়</Link>
              <form action={setBookActive.bind(null, id, !b.active)}>
                <button className="btn btn-block btn-ghost" type="submit">{b.active ? "আর্কাইভ করুন" : "আবার সক্রিয় করুন"}</button>
              </form>
              {user.role === "admin" && (
                <form action={deleteBook.bind(null, id)}>
                  <ConfirmButton className="btn btn-block btn-danger" message={`"${b.title}" স্থায়ীভাবে মুছবেন?`}><Icon name="trash" size={16} />মুছে ফেলুন</ConfirmButton>
                </form>
              )}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

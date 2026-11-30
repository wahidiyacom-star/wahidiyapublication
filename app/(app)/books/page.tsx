import Link from "next/link";
import { AutoSubmitSelect } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader, Pager, StockBadge } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { num, price } from "@/lib/format";
import { PAGE_SIZE, sp, type SearchParams } from "@/lib/constants";
import { producerOptions } from "@/lib/queries";

export const metadata = { title: "বই ও স্টক" };

export default async function Books({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const f = { q: sp(s.q), cat: sp(s.cat), stock: sp(s.stock), show: sp(s.show), producer: sp(s.producer) };
  const page = Math.max(1, Number(sp(s.page)) || 1);

  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replaceAll("?", `$${params.length}`)); };
  if (f.show !== "all") where.push("b.active");
  if (f.q) add("(b.title ilike ? or b.author ilike ? or b.isbn ilike ? or b.translator ilike ?)", `%${f.q}%`);
  if (f.cat) add("b.category = ?", f.cat);
  if (f.producer) add("b.producer_id = ?::int", f.producer);
  if (f.stock === "low") where.push("b.reorder_level > 0 and coalesce(st.qty,0) <= b.reorder_level and coalesce(st.qty,0) > 0");
  if (f.stock === "out") where.push("coalesce(st.qty,0) <= 0");
  if (f.stock === "in") where.push("coalesce(st.qty,0) > 0");
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const base = `from books b left join (select book_id, sum(qty)::int as qty from stock_balance group by 1) st on st.book_id = b.id
                left join parties pr on pr.id = b.producer_id ${w}`;

  const [rows, count, cats, producers] = await Promise.all([
    query<{ id: number; title: string; author: string; isbn: string | null; category: string | null; format: string; mrp: number; reorder_level: number; qty: number; active: boolean; producer: string | null; sale_rate: number; wholesale_rate: number }>(
      `select b.id, b.title, b.author, b.isbn, b.category, b.format, b.mrp::float8 as mrp, b.reorder_level, b.active, pr.name as producer, b.sale_rate::float8 as sale_rate, b.wholesale_rate::float8 as wholesale_rate,
              coalesce(st.qty, 0)::int as qty
       ${base} order by b.title limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params),
    query<{ n: number; copies: number }>(`select count(*)::int as n, coalesce(sum(st.qty),0)::int as copies ${base}`, params),
    query<{ category: string }>(`select distinct category from books where category is not null order by 1`),
    producerOptions(),
  ]);
  const total = count[0]?.n ?? 0;
  const filtered = Boolean(f.q || f.cat || f.stock || f.show || f.producer);

  return (
    <>
      <PageHeader
        title="বই ও স্টক"
        sub={`${num(total)}টি টাইটেল · ${num(count[0]?.copies ?? 0)} কপি মজুদ`}
        actions={<>
          <Link className="btn" href="/reports?r=stock"><Icon name="download" size={16} />স্টক রিপোর্ট</Link>
          <Link className="btn btn-primary" href="/books/new"><Icon name="plus" size={16} />নতুন বই</Link>
        </>}
      />
      <section className="card">
        <form className="toolbar" role="search">
          <div className="grow input-icon">
            <Icon name="search" size={16} />
            <input className="input" name="q" defaultValue={f.q} placeholder="নাম, লেখক, অনুবাদক বা ISBN দিয়ে খুঁজুন" aria-label="খুঁজুন" />
          </div>
          <AutoSubmitSelect className="select" name="cat" defaultValue={f.cat} aria-label="ক্যাটাগরি">
            <option value="">সব ক্যাটাগরি</option>
            {cats.map((c) => <option key={c.category}>{c.category}</option>)}
          </AutoSubmitSelect>
          {producers.length > 0 && (
            <AutoSubmitSelect className="select" name="producer" defaultValue={f.producer} aria-label="উৎপাদক">
              <option value="">সব উৎপাদক</option>
              {producers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </AutoSubmitSelect>
          )}
          <AutoSubmitSelect className="select" name="stock" defaultValue={f.stock} aria-label="স্টক অবস্থা">
            <option value="">সব স্টক অবস্থা</option>
            <option value="in">মজুদ আছে</option>
            <option value="low">কম স্টক</option>
            <option value="out">স্টক শেষ</option>
          </AutoSubmitSelect>
          <AutoSubmitSelect className="select" name="show" defaultValue={f.show} aria-label="সক্রিয়">
            <option value="">সক্রিয় বই</option>
            <option value="all">আর্কাইভসহ সব</option>
          </AutoSubmitSelect>
          <button className="btn" type="submit">খুঁজুন</button>
          {filtered && <Link className="btn btn-ghost" href="/books">মুছুন</Link>}
        </form>

        {rows.length === 0 ? (
          filtered ? <Empty icon="search" title="কিছু পাওয়া যায়নি">ফিল্টার বদলে আবার চেষ্টা করুন।</Empty> : (
            <Empty icon="book" title="এখনো কোনো বই নেই" action={<Link className="btn btn-primary" href="/books/new">প্রথম বই যোগ করুন</Link>}>
              প্রকাশিত প্রতিটি টাইটেল একবার যোগ করুন; তারপর মুদ্রণ গ্রহণ দিয়ে স্টক তুলুন।
            </Empty>
          )
        ) : (
          <div className="table-wrap">
            <table className="responsive">
              <thead>
                <tr><th>বই</th><th>ISBN</th><th>ক্যাটাগরি</th><th className="num">মুদ্রিত মূল্য</th><th className="num">খুচরা দর</th><th className="num">পাইকারী দর</th><th className="num">মজুদ</th><th>অবস্থা</th></tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id}>
                    <td className="full">
                      <Link className="row-link" href={`/books/${b.id}`}>
                        <div className="title">{b.title}{!b.active && <span className="badge plain tone-neutral" style={{ marginLeft: 8 }}>আর্কাইভ</span>}</div>
                        <div className="meta">{b.author} · {b.format}{b.producer ? ` · ${b.producer}` : ""}</div>
                      </Link>
                    </td>
                    <td className="mono hide-sm">{b.isbn ?? "—"}</td>
                    <td className="hide-sm">{b.category ?? "—"}</td>
                    <td className="num hide-sm">{price(b.mrp)}</td>
                    <td className="num hide-sm">{price(b.sale_rate)}</td>
                    <td className="num hide-sm">{price(b.wholesale_rate)}</td>
                    <td className="num"><b>{num(b.qty)}</b></td>
                    <td><StockBadge qty={b.qty} reorder={b.reorder_level} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager base="/books" params={f} page={page} total={total} size={PAGE_SIZE} />
      </section>
    </>
  );
}

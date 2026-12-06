import Link from "next/link";
import { AutoSubmitSelect } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader, Pager } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { num, price } from "@/lib/format";
import { PAGE_SIZE, sp, type SearchParams } from "@/lib/constants";
import { producerOptions } from "@/lib/queries";

export const metadata = { title: "বই (আইটেম)" };

export default async function Books({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const f = { q: sp(s.q), cat: sp(s.cat), show: sp(s.show), producer: sp(s.producer) };
  const page = Math.max(1, Number(sp(s.page)) || 1);

  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replaceAll("?", `$${params.length}`)); };
  if (f.show !== "all") where.push("b.active");
  if (f.q) add("(b.title ilike ? or b.author ilike ? or b.isbn ilike ? or b.translator ilike ?)", `%${f.q}%`);
  if (f.cat) add("b.category = ?", f.cat);
  if (f.producer) add("b.producer_id = ?::int", f.producer);
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const base = `from books b left join parties pr on pr.id = b.producer_id ${w}`;

  const [rows, count, cats, producers] = await Promise.all([
    query<{ id: number; title: string; author: string; isbn: string | null; category: string | null; format: string; mrp: number; cost: number; active: boolean; producer: string | null; sale_rate: number; wholesale_rate: number }>(
      `select b.id, b.title, b.author, b.isbn, b.category, b.format, b.mrp::float8 as mrp, b.cost::float8 as cost, b.active, pr.name as producer, b.sale_rate::float8 as sale_rate, b.wholesale_rate::float8 as wholesale_rate
       ${base} order by b.title limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params),
    query<{ n: number; archived: number; cats: number; avg_mrp: number }>(
      `select count(*)::int as n, count(*) filter (where not b.active)::int as archived,
              count(distinct b.category)::int as cats, coalesce(avg(b.mrp), 0)::float8 as avg_mrp ${base}`, params),
    query<{ category: string }>(`select distinct category from books where category is not null order by 1`),
    producerOptions(),
  ]);
  const total = count[0]?.n ?? 0;
  const filtered = Boolean(f.q || f.cat || f.show || f.producer);
  const c = count[0];

  return (
    <>
      <PageHeader
        title="বই (আইটেম)"
        sub="প্রকাশিত টাইটেলের তালিকা — নাম, লেখক, দাম ও দর। মজুদ ও IN/OUT দেখতে স্টক পাতা।"
        actions={<>
          <Link className="btn" href="/stock"><Icon name="layers" size={16} />স্টক দেখুন</Link>
          <Link className="btn btn-primary" href="/books/new"><Icon name="plus" size={16} />নতুন বই</Link>
        </>}
      />
      <div className="stats">
        <div className="card stat"><div className="label">মোট টাইটেল</div><div className="value">{num(total)}</div><div className="foot">{f.show === "all" ? `আর্কাইভ ${num(c?.archived ?? 0)}টি` : "সক্রিয় বই"}</div></div>
        <div className="card stat"><div className="label">ক্যাটাগরি</div><div className="value">{num(c?.cats ?? 0)}</div><div className="foot">এই তালিকায়</div></div>
        <div className="card stat"><div className="label">গড় মুদ্রিত মূল্য</div><div className="value">{price(c?.avg_mrp ?? 0)}</div><div className="foot">প্রতি বই</div></div>
      </div>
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
                <tr><th>বই</th><th>ISBN</th><th>ক্যাটাগরি</th><th className="num">মুদ্রিত মূল্য</th><th className="num">খুচরা দর</th><th className="num">পাইকারী দর</th><th className="num">উৎপাদন খরচ</th><th /></tr>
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
                    <td className="num hide-sm">{price(b.cost)}</td>
                    <td className="nowrap"><Link className="btn btn-sm btn-ghost" href={`/stock/${b.id}`} title="স্টক ও IN/OUT"><Icon name="layers" size={14} />স্টক</Link></td>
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

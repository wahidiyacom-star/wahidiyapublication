import { one, query } from "./db";

/**
 * স্টক হিসাব: বইভিত্তিক শুরুর মজুদ → IN → OUT → শেষ মজুদ, আর প্রতিটি বইয়ের পুরো লেনদেন ইতিহাস।
 * উৎস: stock_moves ভিউ (মুদ্রণ গ্রহণ, বিক্রয়, ফেরত, উপহার, ট্রান্সফার, সমন্বয় — শুধু চালু চালান)।
 *
 * লোকেশন বাছাই না করলে ট্রান্সফার (এক গুদাম থেকে আরেক গুদামে) IN/OUT-এ ধরা হয় না —
 * মোট মজুদ তাতে বদলায় না। লোকেশন বাছাই করলে সেই লোকেশনের ট্রান্সফারও IN/OUT।
 */

export type StockRow = {
  id: number; title: string; author: string; isbn: string | null; publisher: string | null;
  mrp: number; cost: number; reorder_level: number; active: boolean;
  initial: number; inflow: number; outflow: number; closing: number;
  status: "out" | "low" | "ok";
};

export type StockFilter = {
  from: string; to: string; location?: number | null; q?: string; status?: string; producer?: number | null;
  showAll?: boolean; limit?: number; offset?: number;
};

const STATUS_SQL = `case when closing <= 0 then 'out' when reorder_level > 0 and closing <= reorder_level then 'low' else 'ok' end`;

function stockSql(f: StockFilter) {
  const params: unknown[] = [f.from, f.to, f.location ?? null, (f.q ?? "").trim(), f.producer ?? null, !!f.showAll];
  const sql = `
    with mv as (
      select book_id,
             sum(delta) filter (where doc_date < $1::date) as initial,
             sum(delta) filter (where doc_date between $1::date and $2::date and delta > 0) as inflow,
             -sum(delta) filter (where doc_date between $1::date and $2::date and delta < 0) as outflow,
             sum(delta) filter (where doc_date <= $2::date) as closing
        from stock_moves
       where ($3::int is null and type <> 'transfer') or location_id = $3::int
       group by book_id
    ), rows as (
      select b.id, b.title, b.author, b.isbn, pr.name as publisher, b.mrp::float8 as mrp, b.cost::float8 as cost,
             b.reorder_level, b.active,
             coalesce(mv.initial, 0)::int as initial, coalesce(mv.inflow, 0)::int as inflow,
             coalesce(mv.outflow, 0)::int as outflow, coalesce(mv.closing, 0)::int as closing
        from books b
        left join mv on mv.book_id = b.id
        left join parties pr on pr.id = b.producer_id
       where ($6 or b.active)
         and ($4 = '' or b.title ilike '%' || $4 || '%' or b.author ilike '%' || $4 || '%' or coalesce(b.isbn,'') ilike '%' || $4 || '%')
         and ($5::int is null or b.producer_id = $5::int)
    )
    select *, ${STATUS_SQL} as status from rows
     where ($7 = '' or ${STATUS_SQL} = $7)`;
  params.push(["out", "low", "ok"].includes(f.status ?? "") ? f.status : "");
  return { sql, params };
}

export async function stockList(f: StockFilter) {
  const { sql, params } = stockSql(f);
  const limit = Math.min(500, Math.max(1, f.limit ?? 50)), offset = Math.max(0, f.offset ?? 0);
  const [rows, t] = await Promise.all([
    query<StockRow>(`${sql} order by title limit ${limit} offset ${offset}`, params),
    one<{ titles: number; initial: number; inflow: number; outflow: number; closing: number; value: number; mrp_value: number; low: number; out: number }>(
      `select count(*)::int as titles, coalesce(sum(initial),0)::int as initial, coalesce(sum(inflow),0)::int as inflow,
              coalesce(sum(outflow),0)::int as outflow, coalesce(sum(closing),0)::int as closing,
              coalesce(sum(greatest(closing,0) * cost),0)::float8 as value, coalesce(sum(greatest(closing,0) * mrp),0)::float8 as mrp_value,
              count(*) filter (where status = 'low')::int as low, count(*) filter (where status = 'out')::int as out
         from (${sql}) x`, params),
  ]);
  return { rows, totals: t ?? { titles: 0, initial: 0, inflow: 0, outflow: 0, closing: 0, value: 0, mrp_value: 0, low: 0, out: 0 } };
}

export type StockMove = {
  document_id: number; doc_no: string; doc_date: string; type: string; party_id: number | null; party: string | null;
  location: string | null; from_location: string | null; to_location: string | null;
  inflow: number; outflow: number; balance: number; note: string | null;
};

/**
 * একটি বইয়ের সব IN/OUT (সময় ও লোকেশন অনুযায়ী), চলমান ব্যালান্সসহ।
 * লোকেশন না দিলে ট্রান্সফার একটি সারিতে "ক → খ" দেখায়, IN/OUT শূন্য (মোট মজুদ বদলায় না)।
 */
export async function bookStockHistory(bookId: number, from: string, to: string, location: number | null) {
  const [opening, rows, byLoc] = await Promise.all([
    one<{ q: number }>(
      `select coalesce(sum(delta), 0)::int as q from stock_moves
        where book_id = $1 and doc_date < $2::date and (($3::int is null and type <> 'transfer') or location_id = $3::int)`,
      [bookId, from, location]),
    query<Omit<StockMove, "balance">>(
      `select m.document_id, m.doc_no, to_char(m.doc_date, 'YYYY-MM-DD') as doc_date, m.type, m.party_id, p.name as party,
              lo.name as location, null::text as from_location, null::text as to_location,
              greatest(m.delta, 0)::int as inflow, greatest(-m.delta, 0)::int as outflow, d.note
         from stock_moves m
         join documents d on d.id = m.document_id
         left join parties p on p.id = m.party_id
         left join locations lo on lo.id = m.location_id
        where m.book_id = $1 and m.doc_date between $2::date and $3::date
          and (($4::int is null and m.type <> 'transfer') or m.location_id = $4::int)
       union all
       select d.id, d.doc_no, to_char(d.doc_date, 'YYYY-MM-DD'), d.type, d.party_id, p.name,
              null, fl.name, tl.name, 0, 0, d.note
         from documents d join document_lines l on l.document_id = d.id
         left join parties p on p.id = d.party_id
         left join locations fl on fl.id = d.from_location_id
         left join locations tl on tl.id = d.to_location_id
        where $4::int is null and d.type = 'transfer' and d.status = 'posted' and l.book_id = $1
          and d.doc_date between $2::date and $3::date
        order by 3, 1`,
      [bookId, from, to, location]),
    query<{ id: number; name: string; qty: number }>(
      `select lo.id, lo.name, coalesce(sum(m.delta) filter (where m.doc_date <= $2::date), 0)::int as qty
         from locations lo left join stock_moves m on m.location_id = lo.id and m.book_id = $1
        group by lo.id, lo.name
       having lo.id in (select id from locations where active) or coalesce(sum(m.delta) filter (where m.doc_date <= $2::date), 0) <> 0
        order by lo.name`,
      [bookId, to]),
  ]);
  let bal = opening?.q ?? 0;
  const moves: StockMove[] = rows.map((r) => {
    bal += r.inflow - r.outflow;
    return { ...r, balance: bal };
  });
  const inflow = moves.reduce((a, m) => a + m.inflow, 0);
  const outflow = moves.reduce((a, m) => a + m.outflow, 0);
  return { opening: opening?.q ?? 0, inflow, outflow, closing: (opening?.q ?? 0) + inflow - outflow, moves, byLocation: byLoc };
}

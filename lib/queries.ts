import { query } from "./db";

export type DocRow = {
  id: number; doc_no: string; type: string; doc_date: string; status: string;
  party: string | null; from_name: string | null; to_name: string | null;
  reference: string | null; copies: number; amount: number;
  /** বিক্রয়/গ্রহণ চালানে বাকি (পার্টির হিসাবে); null = প্রযোজ্য নয় */
  due: number | null; on_account: boolean; party_id: number | null;
};

/** চালানের তালিকা — ফিল্টারসহ। where-অংশ প্যারামিটারাইজড। */
export async function listDocuments(opts: {
  type?: string; q?: string; party?: string; location?: string; from?: string; to?: string;
  status?: string; limit: number; offset: number;
}) {
  const where: string[] = ["true"];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replaceAll("?", `$${params.length}`)); };
  if (opts.type) add("d.type = ?", opts.type);
  if (opts.status) add("d.status = ?", opts.status);
  if (opts.party) add("d.party_id = ?::int", opts.party);
  if (opts.location) add("(d.from_location_id = ?::int or d.to_location_id = ?::int)", opts.location);
  if (opts.from) add("d.doc_date >= ?::date", opts.from);
  if (opts.to) add("d.doc_date <= ?::date", opts.to);
  if (opts.q) add("(d.doc_no ilike ? or d.reference ilike ? or p.name ilike ?)", `%${opts.q}%`);
  const w = where.join(" and ");
  const [rows, count] = await Promise.all([
    query<DocRow>(
      `with pg as (
         select d.id, d.doc_no, d.type, d.doc_date, d.status, d.reference, d.party_id, d.on_account,
                d.from_location_id, d.to_location_id, p.name as party
           from documents d left join parties p on p.id = d.party_id
          where ${w}
          order by d.doc_date desc, d.id desc
          limit ${Number(opts.limit) | 0} offset ${Number(opts.offset) | 0}
       )
       select pg.id, pg.doc_no, pg.type, pg.doc_date, pg.status, pg.reference, pg.party, pg.on_account,
              fl.name as from_name, tl.name as to_name,
              coalesce(t.copies, 0)::int as copies, (coalesce(t.amount, 0) + coalesce(c.charges, 0))::float8 as amount,
              pg.party_id, null::float8 as due
         from pg
         left join locations fl on fl.id = pg.from_location_id
         left join locations tl on tl.id = pg.to_location_id
         left join lateral (
           select sum(abs(qty)) as copies, sum(qty * sale_price) as amount
             from document_lines where document_id = pg.id
         ) t on true
         left join lateral (select sum(amount) as charges from document_charges where document_id = pg.id) c on true
        order by pg.doc_date desc, pg.id desc`,
      params,
    ),
    query<{ n: number }>(
      `select count(*)::int as n from documents d left join parties p on p.id = d.party_id where ${w}`,
      params,
    ),
  ]);
  // পরিশোধ অবস্থা: শুধু এই পাতার পার্টিগুলোর জন্য হিসাব (party_id অ্যারে দিলে দ্রুত হয়)
  const partyIds = [...new Set(rows.map((r) => r.party_id).filter((x): x is number => !!x))];
  if (partyIds.length) {
    const st = await query<{ id: number; due: number }>(
      `select id, due::float8 as due from invoice_status where party_id = any($1::int[]) and id = any($2::int[])`,
      [partyIds, rows.map((r) => r.id)]);
    const m = new Map(st.map((x) => [x.id, x.due]));
    for (const r of rows) r.due = m.get(r.id) ?? null;
  }
  return { rows, total: count[0]?.n ?? 0 };
}

export type BookOption = {
  id: number; title: string; author: string; isbn: string | null; mrp: number; cost: number;
  /** বইয়ের মালিক উৎপাদক (parties.id) */
  producer_id: number | null;
  /** গুদামজাত মূল্য: সর্বশেষ মুদ্রণ গ্রহণ চালানের দাম, না থাকলে বইয়ের উৎপাদন খরচ */
  stock_price: number;
  /** বই পাতায় নির্ধারিত খুচরা দর (ব্যক্তি / পাঠক) */
  sale_rate: number;
  /** বই পাতায় নির্ধারিত পাইকারী দর (পরিবেশক / বইবিক্রেতা) */
  wholesale_rate: number;
};

/** সক্রিয় বই; include দিলে সেই বইগুলো আর্কাইভ হলেও আসে (পুরনো চালান এডিটের জন্য) */
export async function bookOptions(include: number[] = []) {
  return query<BookOption>(
    `select b.id, b.title, b.author, b.isbn, b.mrp::float8 as mrp, b.cost::float8 as cost, b.producer_id,
            b.sale_rate::float8 as sale_rate, b.wholesale_rate::float8 as wholesale_rate,
            coalesce(lr.unit_price, b.cost)::float8 as stock_price
       from books b
       left join (
         select distinct on (l.book_id) l.book_id, l.unit_price
           from documents d join document_lines l on l.document_id = d.id
          where d.type = 'receive' and d.status = 'posted' and l.unit_price > 0
          order by l.book_id, d.doc_date desc, d.id desc
       ) lr on lr.book_id = b.id
      where b.active or b.id = any($1::int[]) order by b.title`,
    [include],
  );
}
export async function locationOptions(include: number[] = []) {
  return query<{ id: number; name: string; kind: string }>(
    `select id, name, kind from locations where active or id = any($1::int[]) order by (kind <> 'warehouse'), name`,
    [include],
  );
}
export async function producerOptions() {
  return query<{ id: number; name: string }>(
    `select id, name from parties where kind = 'producer' and active order by name`,
  );
}
export async function partyOptions(include: number[] = []) {
  return query<{ id: number; name: string; kind: string; phone: string | null; default_discount: number }>(
    `select id, name, kind, phone, default_discount::float8 as default_discount from parties
      where active or id = any($1::int[]) order by name`,
    [include],
  );
}

export type ProducerBook = {
  id: number; title: string; cost: number; stock: number; received: number;
  other_copies: number; other_value: number; own_copies: number; own_value: number;
  gift_copies: number; consign: number;
};

/** উৎপাদকের প্রতিটি বই: গৃহীত, মজুদ, অন্যদের কাছে নিট বিক্রি, উৎপাদকের নিজের নেওয়া (ফেরত বাদে) */
export async function producerBooks(producerId: number) {
  return query<ProducerBook>(
    `with pb as (select id, title, cost from books where producer_id = $1::int),
     mv as (
       select l.book_id,
              sum(l.qty) filter (where d.type = 'receive') as received,
              sum(case d.type when 'dispatch' then l.qty else -l.qty end)
                filter (where d.type in ('dispatch','return') and d.party_id is distinct from $1::int) as other_copies,
              sum((case d.type when 'dispatch' then 1 else -1 end) * l.qty * l.sale_price)
                filter (where d.type in ('dispatch','return') and d.party_id is distinct from $1::int) as other_value,
              sum(case d.type when 'dispatch' then l.qty else -l.qty end)
                filter (where d.type in ('dispatch','return') and d.party_id = $1::int) as own_copies,
              sum((case d.type when 'dispatch' then 1 else -1 end) * l.qty * l.sale_price)
                filter (where d.type in ('dispatch','return') and d.party_id = $1::int) as own_value,
              sum(l.qty) filter (where d.type = 'gift') as gift_copies,
              sum((case when d.type = 'return' then -1 else 1 end) * l.qty * l.producer_rate)
                filter (where l.producer_id = $1::int and d.type in ('dispatch','return','gift')) as consign
         from document_lines l join documents d on d.id = l.document_id
        where d.status = 'posted' and l.book_id in (select id from pb)
        group by l.book_id
     ),
     st as (select book_id, sum(qty) as qty from stock_levels where book_id in (select id from pb) group by 1)
     select pb.id, pb.title, pb.cost::float8 as cost,
            coalesce(st.qty, 0)::int as stock, coalesce(mv.received, 0)::int as received,
            coalesce(mv.other_copies, 0)::int as other_copies, coalesce(mv.other_value, 0)::float8 as other_value,
            coalesce(mv.own_copies, 0)::int as own_copies, coalesce(mv.own_value, 0)::float8 as own_value,
            coalesce(mv.gift_copies, 0)::int as gift_copies, coalesce(mv.consign, 0)::float8 as consign
       from pb left join mv on mv.book_id = pb.id left join st on st.book_id = pb.id
      order by pb.title`,
    [producerId],
  );
}

import { query } from "./db";

export type DocRow = {
  id: number; doc_no: string; type: string; doc_date: string; status: string;
  party: string | null; from_name: string | null; to_name: string | null;
  reference: string | null; copies: number; amount: number;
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
      `select d.id, d.doc_no, d.type, d.doc_date, d.status, d.reference,
              p.name as party, fl.name as from_name, tl.name as to_name,
              coalesce(t.copies, 0)::int as copies, coalesce(t.amount, 0)::float8 as amount
         from documents d
         left join parties p on p.id = d.party_id
         left join locations fl on fl.id = d.from_location_id
         left join locations tl on tl.id = d.to_location_id
         left join lateral (
           select sum(abs(qty)) as copies, sum(qty * sale_price) as amount
             from document_lines where document_id = d.id
         ) t on true
        where ${w}
        order by d.doc_date desc, d.id desc
        limit ${Number(opts.limit) | 0} offset ${Number(opts.offset) | 0}`,
      params,
    ),
    query<{ n: number }>(
      `select count(*)::int as n from documents d left join parties p on p.id = d.party_id where ${w}`,
      params,
    ),
  ]);
  return { rows, total: count[0]?.n ?? 0 };
}

export type BookOption = {
  id: number; title: string; author: string; isbn: string | null; mrp: number; cost: number;
  /** বইয়ের মালিক উৎপাদক (parties.id) */
  producer_id: number | null;
  /** গুদামজাত মূল্য: সর্বশেষ মুদ্রণ গ্রহণ চালানের দাম, না থাকলে বইয়ের উৎপাদন খরচ */
  stock_price: number;
  /** বই পাতায় নির্ধারিত বিক্রয় রেট */
  sale_rate: number;
};

/** সক্রিয় বই; include দিলে সেই বইগুলো আর্কাইভ হলেও আসে (পুরনো চালান এডিটের জন্য) */
export async function bookOptions(include: number[] = []) {
  return query<BookOption>(
    `select b.id, b.title, b.author, b.isbn, b.mrp::float8 as mrp, b.cost::float8 as cost, b.producer_id,
            b.sale_rate::float8 as sale_rate,
            coalesce((select l.unit_price from document_lines l join documents d on d.id = l.document_id
                       where l.book_id = b.id and d.type = 'receive' and d.status = 'posted' and l.unit_price > 0
                       order by d.doc_date desc, d.id desc limit 1), b.cost)::float8 as stock_price
       from books b where b.active or b.id = any($1::int[]) order by b.title`,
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
  return query<{ id: number; name: string; kind: string; default_discount: number }>(
    `select id, name, kind, default_discount::float8 as default_discount from parties
      where active or id = any($1::int[]) order by name`,
    [include],
  );
}

export type ProducerBook = {
  id: number; title: string; cost: number; stock: number; received: number;
  other_copies: number; other_value: number; own_copies: number; own_value: number;
};

/** উৎপাদকের প্রতিটি বই: গৃহীত, মজুদ, অন্যদের কাছে নিট বিক্রি, উৎপাদকের নিজের নেওয়া (ফেরত বাদে) */
export async function producerBooks(producerId: number) {
  return query<ProducerBook>(
    `select b.id, b.title, b.cost::float8 as cost,
            coalesce((select sum(qty) from stock_balance s where s.book_id = b.id), 0)::int as stock,
            coalesce((select sum(l2.qty) from document_lines l2 join documents d2 on d2.id = l2.document_id
                       where l2.book_id = b.id and d2.status = 'posted' and d2.type = 'receive'), 0)::int as received,
            coalesce(sum(case d.type when 'dispatch' then l.qty else -l.qty end)
                     filter (where d.id is not null and d.party_id is distinct from $1::int), 0)::int as other_copies,
            coalesce(sum((case d.type when 'dispatch' then 1 else -1 end) * l.qty * l.sale_price)
                     filter (where d.id is not null and d.party_id is distinct from $1::int), 0)::float8 as other_value,
            coalesce(sum(case d.type when 'dispatch' then l.qty else -l.qty end)
                     filter (where d.id is not null and d.party_id = $1::int), 0)::int as own_copies,
            coalesce(sum((case d.type when 'dispatch' then 1 else -1 end) * l.qty * l.sale_price)
                     filter (where d.id is not null and d.party_id = $1::int), 0)::float8 as own_value
       from books b
       left join document_lines l on l.book_id = b.id
       left join documents d on d.id = l.document_id and d.status = 'posted' and d.type in ('dispatch','return')
      where b.producer_id = $1::int
      group by b.id order by b.title`,
    [producerId],
  );
}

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
           select sum(abs(qty)) as copies, sum(qty * unit_price * (1 - discount_pct / 100)) as amount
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

export type BookOption = { id: number; title: string; author: string; isbn: string | null; mrp: number; cost: number };

export async function bookOptions() {
  return query<BookOption>(
    `select id, title, author, isbn, mrp::float8 as mrp, cost::float8 as cost
       from books where active order by title`,
  );
}
export async function locationOptions() {
  return query<{ id: number; name: string; kind: string }>(
    `select id, name, kind from locations where active order by (kind <> 'warehouse'), name`,
  );
}
export async function partyOptions() {
  return query<{ id: number; name: string; kind: string; default_discount: number }>(
    `select id, name, kind, default_discount::float8 as default_discount from parties where active order by name`,
  );
}

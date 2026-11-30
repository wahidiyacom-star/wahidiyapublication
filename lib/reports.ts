import { query } from "./db";

export async function stockReport(locationId: string, category: string, producer = "") {
  const locs = await query<{ id: number; name: string }>(
    `select id, name from locations where (active or exists (select 1 from stock_balance s where s.location_id = locations.id and s.qty <> 0))
       ${locationId ? "and id = $1::int" : ""} order by name`, locationId ? [locationId] : []);
  const params: unknown[] = [];
  let where = "b.active";
  if (category) { params.push(category); where += ` and b.category = $${params.length}`; }
  if (producer) { params.push(producer); where += ` and b.producer_id = $${params.length}::int`; }
  const books = await query<{ id: number; title: string; author: string; isbn: string | null; category: string | null; cost: number; mrp: number }>(
    `select b.id, b.title, b.author, b.isbn, b.category, b.cost::float8 as cost, b.mrp::float8 as mrp
       from books b where ${where} order by b.title`, params);
  const bal = await query<{ book_id: number; location_id: number; qty: number }>(
    `select book_id, location_id, qty from stock_balance where qty <> 0`);
  const map = new Map(bal.map((r) => [`${r.book_id}:${r.location_id}`, r.qty]));
  const rows = books.map((b) => {
    const byLoc = locs.map((l) => map.get(`${b.id}:${l.id}`) ?? 0);
    const total = byLoc.reduce((a, q) => a + q, 0);
    return { ...b, byLoc, total, value: Math.max(0, total) * b.cost };
  });
  return { locs, rows };
}

export async function salesReport(from: string, to: string, producer = "") {
  return query<{ id: number; title: string; author: string; isbn: string | null; sold: number; returned: number; value: number; cost: number }>(
    `select * from (
     select b.id, b.title, b.author, b.isbn,
            coalesce(sum(l.qty) filter (where d.type = 'dispatch'), 0)::int as sold,
            coalesce(sum(l.qty) filter (where d.type = 'return'), 0)::int as returned,
            coalesce(sum((case when d.type = 'dispatch' then 1 else -1 end) * l.qty * l.sale_price), 0)::float8 as value,
            coalesce(sum((case when d.type = 'dispatch' then 1 else -1 end) * l.qty * coalesce(l.unit_cost, b.cost)), 0)::float8 as cost
       from documents d join document_lines l on l.document_id = d.id join books b on b.id = l.book_id
      where d.status = 'posted' and d.type in ('dispatch','return') and d.doc_date between $1::date and $2::date
        and ($3 = '' or b.producer_id = nullif($3, '')::int)
      group by b.id) x order by sold - returned desc, title`, [from, to, producer]);
}

export async function partyReport(from: string, to: string) {
  return query<{ id: number; name: string; kind: string; sold: number; returned: number; out_value: number; ret_value: number }>(
    `select * from (
     select p.id, p.name, p.kind,
            coalesce(sum(l.qty) filter (where d.type = 'dispatch'), 0)::int as sold,
            coalesce(sum(l.qty) filter (where d.type = 'return'), 0)::int as returned,
            coalesce(sum(l.qty * l.sale_price) filter (where d.type = 'dispatch'), 0)::float8 as out_value,
            coalesce(sum(l.qty * l.sale_price) filter (where d.type = 'return'), 0)::float8 as ret_value
       from documents d join document_lines l on l.document_id = d.id join parties p on p.id = d.party_id
      where d.status = 'posted' and d.type in ('dispatch','return') and d.doc_date between $1::date and $2::date
      group by p.id) x order by out_value - ret_value desc`, [from, to]);
}

/** বকেয়া তালিকা: যাদের কাছে পাওনা বা দেনা আছে */
export async function duesReport() {
  return query<{ id: number; name: string; kind: string; phone: string | null; balance: number; oldest: string | null; last_pay: string | null }>(
    `with od as (
       select s.party_id, min(d.doc_date) as oldest
         from invoice_status s join documents d on d.id = s.id
        where s.due > 0 group by s.party_id
     )
     select p.id, p.name, p.kind, p.phone, b.balance::float8 as balance, od.oldest,
            (select max(pay_date) from payments where party_id = p.id) as last_pay
       from party_balances b join parties p on p.id = b.party_id left join od on od.party_id = p.id
      where b.balance <> 0
      order by b.balance desc`);
}

/** আদায় ও পরিশোধ (সময়কালে) */
export async function paymentsReport(from: string, to: string) {
  return query<{ id: number; pay_no: string; pay_date: string; direction: string; party: string; method: string; amount: number; waiver: number; reference: string | null }>(
    `select pm.id, pm.pay_no, pm.pay_date, pm.direction, p.name as party, pm.method,
            pm.amount::float8 as amount, pm.waiver::float8 as waiver, pm.reference
       from payments pm join parties p on p.id = pm.party_id
      where pm.pay_date between $1::date and $2::date
      order by pm.pay_date, pm.id`, [from, to]);
}

/** উপহার / সৌজন্য কপি (সময়কালে): চালানভিত্তিক, বইভিত্তিক ও প্রাপকভিত্তিক — উৎপাদন খরচ ও মুদ্রিত মূল্যে */
export async function giftsReport(from: string, to: string) {
  const base = `from documents d join document_lines l on l.document_id = d.id join books b on b.id = l.book_id
       left join parties p on p.id = d.party_id
      where d.type = 'gift' and d.status = 'posted' and d.doc_date between $1::date and $2::date`;
  const sums = `sum(l.qty)::int as copies, sum(l.qty * l.unit_price)::float8 as mrp_value,
            sum(l.qty * coalesce(l.unit_cost, b.cost))::float8 as cost_value`;
  const [docs, byBook, byRecipient] = await Promise.all([
    query<{ id: number; doc_no: string; doc_date: string; recipient: string | null; kind: string | null; note: string | null; copies: number; mrp_value: number; cost_value: number }>(
      `select d.id, d.doc_no, d.doc_date, p.name as recipient, p.kind, d.note, ${sums} ${base}
        group by d.id, p.name, p.kind order by d.doc_date, d.id`, [from, to]),
    query<{ id: number; title: string; author: string; copies: number; mrp_value: number; cost_value: number }>(
      `select b.id, b.title, b.author, ${sums} ${base} group by b.id order by cost_value desc`, [from, to]),
    query<{ id: number | null; name: string | null; kind: string | null; copies: number; mrp_value: number; cost_value: number; gifts: number }>(
      `select p.id, p.name, p.kind, ${sums}, count(distinct d.id)::int as gifts ${base}
        group by p.id order by cost_value desc`, [from, to]),
  ]);
  return { docs, byBook, byRecipient };
}

/** মাসের শুরু থেকে আজ পর্যন্ত (ঢাকা সময়) */
export function defaultRange(from: string, to: string) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
  const ok = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  return { from: ok(from) ? from : `${today.slice(0, 8)}01`, to: ok(to) ? to : today };
}

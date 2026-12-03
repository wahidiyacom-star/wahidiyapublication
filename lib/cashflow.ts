import { one, query } from "./db";
import { PAY_METHODS } from "./constants";

/**
 * নগদ প্রবাহ বিবরণী (Cash Flow Statement)
 *
 * শুধু আসল টাকার লেনদেন ধরা হয় — আদায়/পরিশোধ (payments) ও খরচ (expenses)।
 * বাকিতে বিক্রি, মওকুফ, উপহার — এগুলোতে টাকা হাতবদল হয় না, তাই এখানে নেই।
 *
 * প্রাপ্তি (in):
 *   sale_cash   — চালানের সাথেই নেওয়া টাকা (নগদ বিক্রি)
 *   collection  — পরে আদায় করা বাকি / অন্যান্য প্রাপ্তি
 * প্রদান (out):
 *   production  — প্রেস/উৎপাদক/মুদ্রণ গ্রহণ চালানের টাকা পরিশোধ
 *   refund      — ফেরত চালানে ফেরত দেওয়া টাকা
 *   party_other — অন্য পার্টিকে পরিশোধ (অগ্রিম ফেরত ইত্যাদি)
 *   expense:<id> — খাতভিত্তিক চলমান খরচ
 *
 * শুরুর ব্যালান্স = সিস্টেমে লেখা প্রথম লেনদেন থেকে শুরুর তারিখের আগের দিন পর্যন্ত (প্রাপ্তি − প্রদান)।
 */

export type CashLine = { key: string; label: string; amount: number; count: number };
export type CashMethod = { method: string; label: string; opening: number; inflow: number; outflow: number; closing: number };
export type CashDay = { date: string; inflow: number; outflow: number; net: number; balance: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

const IN_LABELS: Record<string, string> = {
  sale_cash: "নগদ বিক্রি (চালানের সাথে নেওয়া টাকা)",
  collection: "বাকি আদায় ও অন্যান্য প্রাপ্তি",
};
const OUT_LABELS: Record<string, string> = {
  production: "মুদ্রণ / উৎপাদন খরচ পরিশোধ (প্রেস ও উৎপাদক)",
  refund: "ফেরত বইয়ের টাকা ফেরত",
  party_other: "পার্টিকে অন্যান্য পরিশোধ",
};

/** প্রতিটি আদায়/পরিশোধের শ্রেণি (SQL) */
const KIND_SQL = `
  case
    when pm.direction = 'in' then case when pm.with_doc and d.type = 'dispatch' then 'sale_cash' else 'collection' end
    when d.type = 'return' then 'refund'
    when d.type = 'receive' or pa.kind in ('press','producer') then 'production'
    else 'party_other'
  end`;

export async function cashFlow(from: string, to: string) {
  const [payRows, expRows, opening, days, waived] = await Promise.all([
    query<{ kind: string; direction: "in" | "out"; method: string; amount: number; n: number }>(
      `select ${KIND_SQL} as kind, pm.direction, pm.method, sum(pm.amount)::float8 as amount, count(*)::int as n
         from payments pm join parties pa on pa.id = pm.party_id left join documents d on d.id = pm.document_id
        where pm.pay_date between $1::date and $2::date and pm.amount > 0
        group by 1, 2, 3`, [from, to]),
    query<{ id: number; name: string; method: string; amount: number; n: number }>(
      `select c.id, c.name, e.method, sum(e.amount)::float8 as amount, count(*)::int as n
         from expenses e join expense_categories c on c.id = e.category_id
        where e.exp_date between $1::date and $2::date
        group by c.id, c.name, e.method`, [from, to]),
    query<{ method: string; amount: number }>(
      `select method, sum(amount)::float8 as amount from (
         select method, case when direction = 'in' then amount else -amount end as amount from payments where pay_date < $1::date
         union all
         select method, -amount from expenses where exp_date < $1::date
       ) x group by method`, [from]),
    query<{ date: string; inflow: number; outflow: number }>(
      `select to_char(d, 'YYYY-MM-DD') as date, sum(i)::float8 as inflow, sum(o)::float8 as outflow from (
         select pay_date as d, case when direction = 'in' then amount else 0 end as i, case when direction = 'out' then amount else 0 end as o
           from payments where pay_date between $1::date and $2::date and amount > 0
         union all
         select exp_date, 0, amount from expenses where exp_date between $1::date and $2::date
       ) x group by d order by d`, [from, to]),
    one<{ waiver: number }>(
      `select coalesce(sum(waiver), 0)::float8 as waiver from payments where pay_date between $1::date and $2::date`, [from, to]),
  ]);

  // প্রাপ্তি ও প্রদানের লাইন
  const group = (rows: { key: string; label: string; amount: number; n: number }[]) => {
    const m = new Map<string, CashLine>();
    for (const r of rows) {
      const cur = m.get(r.key) ?? { key: r.key, label: r.label, amount: 0, count: 0 };
      cur.amount += r.amount;
      cur.count += r.n;
      m.set(r.key, cur);
    }
    return [...m.values()].map((l) => ({ ...l, amount: r2(l.amount) })).sort((a, b) => b.amount - a.amount);
  };
  const inflows = group(payRows.filter((r) => r.direction === "in").map((r) => ({ key: r.kind, label: IN_LABELS[r.kind] ?? r.kind, amount: r.amount, n: r.n })));
  const partyOut = group(payRows.filter((r) => r.direction === "out").map((r) => ({ key: r.kind, label: OUT_LABELS[r.kind] ?? r.kind, amount: r.amount, n: r.n })));
  const expenseOut = group(expRows.map((r) => ({ key: `expense:${r.id}`, label: r.name, amount: r.amount, n: r.n })));

  const totalIn = r2(inflows.reduce((a, l) => a + l.amount, 0));
  const totalPartyOut = r2(partyOut.reduce((a, l) => a + l.amount, 0));
  const totalExpense = r2(expenseOut.reduce((a, l) => a + l.amount, 0));
  const totalOut = r2(totalPartyOut + totalExpense);
  const openingTotal = r2(opening.reduce((a, o) => a + o.amount, 0));

  // মাধ্যমভিত্তিক (ক্যাশ, বিকাশ, ব্যাংক …) শুরু → প্রাপ্তি → প্রদান → শেষ
  const methods = new Map<string, CashMethod>();
  const mget = (k: string) => {
    if (!methods.has(k)) methods.set(k, { method: k, label: PAY_METHODS[k] ?? k, opening: 0, inflow: 0, outflow: 0, closing: 0 });
    return methods.get(k)!;
  };
  for (const o of opening) mget(o.method).opening += o.amount;
  for (const r of payRows) (r.direction === "in" ? (mget(r.method).inflow += r.amount) : (mget(r.method).outflow += r.amount));
  for (const r of expRows) mget(r.method).outflow += r.amount;
  const byMethod = [...methods.values()]
    .map((m) => ({ ...m, opening: r2(m.opening), inflow: r2(m.inflow), outflow: r2(m.outflow), closing: r2(m.opening + m.inflow - m.outflow) }))
    .filter((m) => m.opening || m.inflow || m.outflow)
    .sort((a, b) => Object.keys(PAY_METHODS).indexOf(a.method) - Object.keys(PAY_METHODS).indexOf(b.method));

  // দিনভিত্তিক চলমান ব্যালান্স
  let bal = openingTotal;
  const daily: CashDay[] = days.map((d) => {
    bal += d.inflow - d.outflow;
    return { date: d.date, inflow: r2(d.inflow), outflow: r2(d.outflow), net: r2(d.inflow - d.outflow), balance: r2(bal) };
  });

  return {
    from, to,
    opening: openingTotal,
    inflows, total_in: totalIn,
    party_outflows: partyOut, expense_outflows: expenseOut,
    total_party_out: totalPartyOut, total_expense: totalExpense, total_out: totalOut,
    net: r2(totalIn - totalOut),
    closing: r2(openingTotal + totalIn - totalOut),
    by_method: byMethod,
    daily,
    /** টাকা হাতবদল হয়নি, শুধু তথ্যের জন্য */
    non_cash: { waiver: r2(waived?.waiver ?? 0) },
  };
}

export type CashFlow = Awaited<ReturnType<typeof cashFlow>>;

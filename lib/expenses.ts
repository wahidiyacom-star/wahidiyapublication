import { one, query } from "./db";
import { PAY_METHODS } from "./constants";

/**
 * খরচ (Expenses) — খাতভিত্তিক খরচের তালিকা, সারাংশ ও লাভ-ক্ষতি।
 * টেবিল ও ফাংশন: db/migrations/012_expenses.sql
 */

export type ExpenseCategory = { id: number; name: string; sort: number; active: boolean; used: number };
export type ExpenseItem = {
  id: number; exp_no: string; exp_date: string; category_id: number; category: string;
  amount: number; method: string; method_label: string; paid_to: string | null; reference: string | null; note: string | null;
  created_by_name: string | null; created_at: string; updated_at: string | null;
};

const iso = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(d);
const isDate = (s: string | null | undefined) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** from/to না দিলে চলতি মাস */
export function expenseRange(from?: string | null, to?: string | null) {
  const today = iso(new Date());
  return { from: isDate(from) ? from! : `${today.slice(0, 8)}01`, to: isDate(to) ? to! : today };
}

export async function expenseCategories(all = false) {
  return query<ExpenseCategory>(
    `select c.id, c.name, c.sort, c.active, (select count(*)::int from expenses e where e.category_id = c.id) as used
       from expense_categories c where ($1 or c.active) order by c.sort, c.name`, [all]);
}

const SELECT = `
  select e.id, e.exp_no, to_char(e.exp_date, 'YYYY-MM-DD') as exp_date, e.category_id, c.name as category,
         e.amount::float8 as amount, e.method, e.paid_to, e.reference, e.note,
         u.name as created_by_name, e.created_at, e.updated_at
    from expenses e join expense_categories c on c.id = e.category_id left join users u on u.id = e.created_by`;

const withLabel = <T extends { method: string }>(r: T) => ({ ...r, method_label: PAY_METHODS[r.method] ?? r.method });

export async function listExpenses(f: { from: string; to: string; category?: number | null; method?: string; q?: string; limit?: number; offset?: number }) {
  const q = (f.q ?? "").trim();
  const params = [f.from, f.to, f.category ?? null, q, f.method ?? ""];
  const where = `e.exp_date between $1::date and $2::date and ($3::int is null or e.category_id = $3)
                 and ($4 = '' or e.exp_no ilike '%' || $4 || '%' or coalesce(e.paid_to,'') ilike '%' || $4 || '%'
                      or coalesce(e.note,'') ilike '%' || $4 || '%' or coalesce(e.reference,'') ilike '%' || $4 || '%')
                 and ($5 = '' or e.method = $5)`;
  const limit = Math.min(200, Math.max(1, f.limit ?? 50)), offset = Math.max(0, f.offset ?? 0);
  const [items, agg] = await Promise.all([
    query<Omit<ExpenseItem, "method_label">>(`${SELECT} where ${where} order by e.exp_date desc, e.id desc limit ${limit} offset ${offset}`, params),
    one<{ n: number; total: number }>(`select count(*)::int as n, coalesce(sum(e.amount), 0)::float8 as total from expenses e where ${where}`, params),
  ]);
  return { total_count: agg?.n ?? 0, total_amount: agg?.total ?? 0, items: items.map(withLabel) };
}

export async function getExpense(id: number) {
  const r = await one<Omit<ExpenseItem, "method_label">>(`${SELECT} where e.id = $1`, [id]);
  return r ? withLabel(r) : null;
}

/**
 * সময়কালের সারাংশ: খাতভিত্তিক খরচ + মোটা দাগের লাভ-ক্ষতি।
 * বিক্রয় = বিক্রয় চালান − ফেরত (বইয়ের দাম), চার্জ = চালানের অতিরিক্ত চার্জ − বিশেষ ছাড়,
 * বিক্রিত বইয়ের খরচ = উৎপাদন/গুদামজাত মূল্য, উপহার = উপহার দেওয়া বইয়ের উৎপাদন মূল্য।
 */
export async function expenseSummary(from: string, to: string) {
  const [byCategory, byMethod, p] = await Promise.all([
    query<{ id: number; name: string; count: number; amount: number }>(
      `select c.id, c.name, count(e.id)::int as count, coalesce(sum(e.amount), 0)::float8 as amount
         from expense_categories c join expenses e on e.category_id = c.id
        where e.exp_date between $1::date and $2::date
        group by c.id order by amount desc`, [from, to]),
    query<{ method: string; amount: number }>(
      `select method, sum(amount)::float8 as amount from expenses
        where exp_date between $1::date and $2::date group by method order by amount desc`, [from, to]),
    one<{ sales: number; cogs: number; charges: number; gift_cost: number }>(
      `select
         coalesce((select sum((case when d.type = 'dispatch' then 1 else -1 end) * l.qty * l.sale_price)
                     from documents d join document_lines l on l.document_id = d.id
                    where d.status = 'posted' and d.type in ('dispatch','return') and d.doc_date between $1::date and $2::date), 0)::float8 as sales,
         coalesce((select sum((case when d.type = 'dispatch' then 1 else -1 end) * l.qty * coalesce(l.unit_cost, b.cost))
                     from documents d join document_lines l on l.document_id = d.id join books b on b.id = l.book_id
                    where d.status = 'posted' and d.type in ('dispatch','return') and d.doc_date between $1::date and $2::date), 0)::float8 as cogs,
         coalesce((select sum((case when d.type = 'dispatch' then 1 else -1 end) * (case when c.kind = 'discount' then -c.amount else c.amount end))
                     from documents d join document_charges c on c.document_id = d.id
                    where d.status = 'posted' and d.type in ('dispatch','return') and d.doc_date between $1::date and $2::date), 0)::float8 as charges,
         coalesce((select sum(l.qty * coalesce(l.unit_cost, b.cost))
                     from documents d join document_lines l on l.document_id = d.id join books b on b.id = l.book_id
                    where d.status = 'posted' and d.type = 'gift' and d.doc_date between $1::date and $2::date), 0)::float8 as gift_cost`,
      [from, to]),
  ]);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const expenses = byCategory.reduce((a, c) => a + c.amount, 0);
  const s = p ?? { sales: 0, cogs: 0, charges: 0, gift_cost: 0 };
  const gross = s.sales + s.charges - s.cogs;
  return {
    from, to,
    total: r2(expenses),
    by_category: byCategory.map((c) => ({ ...c, share: expenses ? r2((c.amount / expenses) * 100) : 0 })),
    by_method: byMethod.map((m) => ({ ...m, method_label: PAY_METHODS[m.method] ?? m.method })),
    profit: {
      sales: r2(s.sales), charges: r2(s.charges), cogs: r2(s.cogs),
      gross_profit: r2(gross), expenses: r2(expenses), gift_cost: r2(s.gift_cost),
      net_profit: r2(gross - expenses - s.gift_cost),
    },
  };
}

import { handleDbErr, jsonOk, optionsResponse, requireApiUser } from "@/lib/api-v1";
import { one } from "@/lib/db";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return optionsResponse(req);
}

export async function GET(req: Request) {
  const auth = await requireApiUser(req);
  if (auth instanceof Response) return auth;

  try {
    const row = await one<{
      titles: number;
      copies: number;
      stock_cost_value: number;
      stock_mrp_value: number;
      receivable: number;
      payable: number;
      low_stock: number;
      sales_today: number;
      sales_month: number;
      collected_today: number;
    }>(`
      with dhaka as (select (now() at time zone 'Asia/Dhaka')::date as today)
      select
        (select count(*)::int from books where active) as titles,
        coalesce((select sum(qty) from stock_balance), 0)::int as copies,
        coalesce((select sum(s.qty * b.cost) from stock_balance s join books b on b.id = s.book_id where s.qty > 0), 0)::float8 as stock_cost_value,
        coalesce((select sum(s.qty * b.mrp) from stock_balance s join books b on b.id = s.book_id where s.qty > 0), 0)::float8 as stock_mrp_value,
        coalesce((select sum(balance) filter (where balance > 0) from party_balances), 0)::float8 as receivable,
        coalesce((select -sum(balance) filter (where balance < 0) from party_balances), 0)::float8 as payable,
        (select count(*)::int from (
           select b.id from books b left join stock_balance s on s.book_id = b.id
            where b.active and b.reorder_level > 0
            group by b.id having coalesce(sum(s.qty), 0) <= b.reorder_level
         ) x) as low_stock,
        coalesce((
          select sum((case d.type when 'dispatch' then 1 when 'return' then -1 else 0 end) * l.qty * l.sale_price)
            from documents d join document_lines l on l.document_id = d.id, dhaka
           where d.status = 'posted' and d.type in ('dispatch','return') and d.doc_date = dhaka.today
        ), 0)::float8 as sales_today,
        coalesce((
          select sum((case d.type when 'dispatch' then 1 when 'return' then -1 else 0 end) * l.qty * l.sale_price)
            from documents d join document_lines l on l.document_id = d.id, dhaka
           where d.status = 'posted' and d.type in ('dispatch','return')
             and d.doc_date >= date_trunc('month', dhaka.today)::date
        ), 0)::float8 as sales_month,
        coalesce((
          select sum(amount) from payments, dhaka
           where direction = 'in' and pay_date = dhaka.today
        ), 0)::float8 as collected_today
    `);

    return jsonOk(
      req,
      row ?? {
        titles: 0,
        copies: 0,
        stock_cost_value: 0,
        stock_mrp_value: 0,
        receivable: 0,
        payable: 0,
        low_stock: 0,
        sales_today: 0,
        sales_month: 0,
        collected_today: 0,
      },
    );
  } catch (e) {
    return handleDbErr(req, e);
  }
}

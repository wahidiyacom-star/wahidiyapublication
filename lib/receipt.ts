import { one } from "./db";
import { PAY_METHODS } from "./constants";

/**
 * আদায়/পরিশোধ রসিদের পূর্ণ তথ্য — ওয়েবের রসিদ পাতা ও মোবাইল API দুটোই এটি ব্যবহার করে।
 *
 * balance_before = এই রসিদের আগে পার্টির ব্যালান্স, balance_after = ঠিক এই রসিদের পরে
 * (খাতার চলমান হিসাব থেকে — পরে আরও লেনদেন হলেও রসিদের সংখ্যা বদলায় না)।
 * balance_now = এখনকার ব্যালান্স। ধনাত্মক = পার্টির কাছে পাওনা, ঋণাত্মক = দেনা।
 * চালানে যুক্ত থাকলে: doc_total = চালানের মোট, doc_due_now = চালানে এখন বাকি।
 */
export type ReceiptInfo = {
  id: number; pay_no: string; direction: "in" | "out"; pay_date: string;
  amount: number; waiver: number; method: string; method_label: string;
  reference: string | null; note: string | null; with_doc: boolean;
  party_id: number; party_name: string; party_phone: string | null; party_address: string | null;
  document_id: number | null; doc_no: string | null; doc_date: string | null; doc_total: number | null; doc_due_now: number | null;
  balance_before: number; balance_after: number; balance_now: number;
  created_by_name: string | null; created_at: string;
};

export async function receiptInfo(id: number): Promise<ReceiptInfo | null> {
  const r = await one<Omit<ReceiptInfo, "method_label">>(
    `with pm as (select * from payments where id = $1),
          led as (
            select source, source_id, amount,
                   sum(amount) over (order by entry_date, sort_id) as running
              from party_ledger where party_id = (select party_id from pm)
          )
     select pm.id, pm.pay_no, pm.direction, to_char(pm.pay_date, 'YYYY-MM-DD') as pay_date,
            pm.amount::float8 as amount, pm.waiver::float8 as waiver, pm.method, pm.reference, pm.note,
            coalesce(pm.with_doc, false) as with_doc,
            pm.party_id, pa.name as party_name, pa.phone as party_phone, pa.address as party_address,
            pm.document_id, d.doc_no, to_char(d.doc_date, 'YYYY-MM-DD') as doc_date, d.total::float8 as doc_total,
            (select s.due::float8 from invoice_status s where s.party_id = d.party_id and s.id = d.id) as doc_due_now,
            coalesce((select (running - amount)::float8 from led where source = 'payment' and source_id = pm.id), 0) as balance_before,
            coalesce((select running::float8 from led where source = 'payment' and source_id = pm.id), 0) as balance_after,
            coalesce((select balance::float8 from party_balances where party_id = pm.party_id), 0) as balance_now,
            u.name as created_by_name, pm.created_at
       from pm
       join parties pa on pa.id = pm.party_id
       left join documents d on d.id = pm.document_id
       left join users u on u.id = pm.created_by`,
    [id],
  );
  return r ? { ...r, method_label: PAY_METHODS[r.method] ?? r.method } : null;
}

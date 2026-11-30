import { getUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { DOC_TYPES, PARTY_KINDS, PAY_METHODS, isDocType } from "@/lib/constants";
import { defaultRange, duesReport, giftsReport, partyReport, paymentsReport, salesReport, stockReport } from "@/lib/reports";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // স্প্রেডশিটে ফর্মুলা হিসেবে চলা ঠেকাতে
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(req: Request) {
  if (!(await getUser())) return new Response("Unauthorized", { status: 401 });
  const url = new URL(req.url);
  const r = url.searchParams.get("r") ?? "stock";
  const { from, to } = defaultRange(url.searchParams.get("from") ?? "", url.searchParams.get("to") ?? "");
  let head: string[] = [];
  let rows: unknown[][] = [];
  let name = r;

  if (r === "stock") {
    const { locs, rows: data } = await stockReport(url.searchParams.get("location") ?? "", url.searchParams.get("cat") ?? "", url.searchParams.get("producer") ?? "");
    head = ["বই", "লেখক", "ISBN", "ক্যাটাগরি", ...locs.map((l) => l.name), "মোট কপি", "প্রতি কপি খরচ", "মজুদ মূল্য"];
    rows = data.map((b) => [b.title, b.author, b.isbn, b.category, ...b.byLoc, b.total, b.cost, b.value.toFixed(2)]);
    name = `stock-${to}`;
  } else if (r === "sales") {
    head = ["বই", "লেখক", "ISBN", "প্রেরণ", "ফেরত", "নিট কপি", "নিট বিক্রয় (৳)", "উৎপাদন খরচ (৳)", "মোট লাভ (৳)"];
    rows = (await salesReport(from, to, url.searchParams.get("producer") ?? "")).map((s) => [s.title, s.author, s.isbn, s.sold, s.returned, s.sold - s.returned, s.value.toFixed(2), s.cost.toFixed(2), (s.value - s.cost).toFixed(2)]);
    name = `sales-by-title-${from}-to-${to}`;
  } else if (r === "parties") {
    head = ["পার্টি", "ধরন", "প্রেরণ কপি", "ফেরত কপি", "প্রেরণ মূল্য", "ফেরত মূল্য", "নিট বিক্রয় (৳)"];
    rows = (await partyReport(from, to)).map((p) => [p.name, PARTY_KINDS[p.kind], p.sold, p.returned, p.out_value.toFixed(2), p.ret_value.toFixed(2), (p.out_value - p.ret_value).toFixed(2)]);
    name = `sales-by-party-${from}-to-${to}`;
  } else if (r === "documents") {
    const data = await query(
      `select d.doc_no, d.doc_date::text as doc_date, d.type, d.status, p.name as party, fl.name as from_name, tl.name as to_name,
              d.reference, b.title, b.isbn, l.qty, l.unit_price, l.discount_pct, l.sale_price,
              round(l.qty * l.sale_price, 2) as total
         from documents d join document_lines l on l.document_id = d.id join books b on b.id = l.book_id
         left join parties p on p.id = d.party_id
         left join locations fl on fl.id = d.from_location_id left join locations tl on tl.id = d.to_location_id
        where d.doc_date between $1::date and $2::date order by d.doc_date, d.id, l.id`, [from, to]);
    head = ["চালান নং", "তারিখ", "ধরন", "অবস্থা", "পার্টি", "থেকে", "যেখানে", "রেফারেন্স", "বই", "ISBN", "সংখ্যা", "মুদ্রিত মূল্য", "ছাড় %", "বিক্রয় মূল্য", "মোট মূল্য"];
    rows = data.map((d) => [d.doc_no, d.doc_date, isDocType(d.type) ? DOC_TYPES[d.type].label : d.type, d.status === "void" ? "বাতিল" : "পোস্টেড",
      d.party, d.from_name, d.to_name, d.reference, d.title, d.isbn, d.qty, d.unit_price, d.discount_pct, d.sale_price, d.total]);
    name = `documents-${from}-to-${to}`;
  } else if (r === "dues") {
    head = ["পার্টি", "ধরন", "ফোন", "পাওনা (+) / দেনা (−)", "সবচেয়ে পুরনো বাকি", "শেষ লেনদেন"];
    rows = (await duesReport()).map((d) => [d.name, PARTY_KINDS[d.kind], d.phone, d.balance.toFixed(2), d.oldest ? String(d.oldest).slice(0, 10) : "", d.last_pay ? String(d.last_pay).slice(0, 10) : ""]);
    name = `dues-${to}`;
  } else if (r === "payments") {
    head = ["রসিদ নং", "তারিখ", "ধরন", "পার্টি", "মাধ্যম", "টাকা", "মওকুফ", "লেনদেন নং"];
    rows = (await paymentsReport(from, to)).map((p) => [p.pay_no, String(p.pay_date).slice(0, 10), p.direction === "in" ? "আদায়" : "পরিশোধ", p.party, PAY_METHODS[p.method] ?? p.method, p.amount.toFixed(2), p.waiver.toFixed(2), p.reference]);
    name = `payments-${from}-to-${to}`;
  } else if (r === "gifts") {
    head = ["চালান নং", "তারিখ", "প্রাপক", "প্রাপকের ধরন", "নোট", "কপি", "উৎপাদন খরচে", "মুদ্রিত মূল্যে"];
    rows = (await giftsReport(from, to)).docs.map((g) => [g.doc_no, String(g.doc_date).slice(0, 10), g.recipient, g.kind ? PARTY_KINDS[g.kind] : "", g.note, g.copies, g.cost_value.toFixed(2), g.mrp_value.toFixed(2)]);
    name = `gifts-${from}-to-${to}`;
  } else if (r === "ledger") {
    const party = Number(url.searchParams.get("party"));
    if (!Number.isInteger(party)) return new Response("party required", { status: 400 });
    const data = await query(
      `select entry_date::text as entry_date, source, ref_no, kind, amount::float8 as amount,
              (sum(amount) over (order by entry_date, sort_id))::float8 as running
         from party_ledger where party_id = $1 order by entry_date, sort_id`, [party]);
    head = ["তারিখ", "ধরন", "রেফ", "পাওনা বাড়ল", "পাওনা কমল", "ব্যালান্স"];
    rows = data.map((e) => [e.entry_date, `${e.source}:${e.kind}`, e.ref_no, e.amount > 0 ? e.amount.toFixed(2) : "", e.amount < 0 ? (-e.amount).toFixed(2) : "", e.running.toFixed(2)]);
    name = `ledger-party-${party}`;
  } else {
    return new Response("Unknown report", { status: 400 });
  }
  const csv = "﻿" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

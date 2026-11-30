import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { PageHeader, TypeBadge } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { isoDate } from "@/lib/format";
import { bookOptions, locationOptions, partyOptions } from "@/lib/queries";
import { DOC_TYPES, isDocType } from "@/lib/constants";
import { DocumentForm, type DocInitial } from "../../new/DocumentForm";

export const metadata = { title: "চালান এডিট" };

export default async function EditDocument({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const d = await one<Omit<DocInitial, "lines" | "charges"> & { type: string; status: string }>(
    `select id, doc_no, type, status, to_char(doc_date, 'YYYY-MM-DD') as doc_date,
            from_location_id, to_location_id, party_id, reference, note
       from documents where id = $1`, [id]);
  if (!d || !isDocType(d.type)) notFound();
  const type = d.type;

  if (d.status === "void") {
    return (
      <>
        <PageHeader title={`${d.doc_no} এডিট`} crumbs={[{ href: "/documents", label: "চালান ও লেনদেন" }, { href: `/documents/${id}`, label: d.doc_no }]} />
        <div className="alert alert-warn"><Icon name="alert" size={17} />বাতিল চালান এডিট করা যায় না। দরকার হলে নতুন চালান লিখুন, অথবা এটি মুছে ফেলুন।</div>
        <Link className="btn" href={`/documents/${id}`}>চালানে ফিরুন</Link>
      </>
    );
  }

  const [lines, charges, pays] = await Promise.all([
    query<DocInitial["lines"][number]>(
      `select book_id, qty, unit_price::float8 as unit_price, discount_pct::float8 as discount_pct, sale_price::float8 as sale_price
         from document_lines where document_id = $1 order by id`, [id]),
    query<DocInitial["charges"][number]>(
      `select label, amount::float8 as amount, kind from document_charges where document_id = $1 order by id`, [id]),
    // চালানের সাথে লেখা পরিশোধ (একাধিক থাকলে যোগফল; সেভে একটিতে একত্র হয়)
    query<{ amount: number; method: string; pay_no: string }>(
      `select sum(amount)::float8 as amount, (array_agg(method order by id))[1] as method, (array_agg(pay_no order by id))[1] as pay_no
         from payments where document_id = $1 having count(*) > 0`, [id]),
  ]);
  const bookIds = lines.map((l) => l.book_id);
  const locIds = [d.from_location_id, d.to_location_id].filter((x): x is number => Boolean(x));
  const [books, locations, parties, stock] = await Promise.all([
    bookOptions(bookIds), locationOptions(locIds), partyOptions(d.party_id ? [d.party_id] : []),
    // এই চালানটি বাদ দিয়ে মজুদ — এডিটের সময় "মজুদ" কলামে আসল প্রাপ্যতা দেখাতে
    query<{ b: number; l: number; q: number }>(
      `select b, l, sum(q)::int as q from (
         select book_id as b, location_id as l, qty as q from stock_levels
         union all
         select book_id, location_id, -delta from stock_moves where document_id = $1
       ) x group by 1, 2 having sum(q) <> 0`, [id]),
  ]);

  return (
    <>
      <PageHeader
        title={<>এডিট: <span className="mono">{d.doc_no}</span></>}
        sub={<><TypeBadge type={type} /> {DOC_TYPES[type].label} — ধরন বদলানো যায় না</>}
        crumbs={[{ href: "/documents", label: "চালান ও লেনদেন" }, { href: `/documents/${id}`, label: d.doc_no }]}
      />
      <div className="alert alert-warn"><Icon name="alert" size={17} />
        <span>সেভ করলে চালানের আগের লাইনগুলো এই নতুন লাইন দিয়ে বদলে যাবে, আর স্টক নতুন করে হিসাব হবে। আগের অবস্থা অডিট লগে জমা থাকবে।</span>
      </div>
      <DocumentForm type={type} books={books} locations={locations} parties={parties} stock={stock}
        initialBook={null} today={isoDate()} initial={{ ...d, lines, charges, payment: pays[0] ?? null }} />
    </>
  );
}

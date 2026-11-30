import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { PageHeader, TypeBadge } from "@/components/ui";
import { voidDocument } from "@/lib/actions/documents";
import { requireUser } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { date, num, price, tk } from "@/lib/format";
import { DOC_TYPES, isDocType, sp, type SearchParams } from "@/lib/constants";
import { VoidForm } from "./VoidForm";

export const metadata = { title: "চালান" };

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const user = await requireUser();
  const id = Number((await params).id);
  const saved = sp((await searchParams).saved) === "1";
  if (!Number.isInteger(id)) notFound();
  const [d, lines] = await Promise.all([
    one(`select d.*, p.name as party_name, p.phone as party_phone, p.address as party_address,
                fl.name as from_name, tl.name as to_name, cu.name as created_by_name, vu.name as voided_by_name
           from documents d
           left join parties p on p.id = d.party_id
           left join locations fl on fl.id = d.from_location_id
           left join locations tl on tl.id = d.to_location_id
           left join users cu on cu.id = d.created_by
           left join users vu on vu.id = d.voided_by
          where d.id = $1`, [id]),
    query<{ book_id: number; title: string; author: string; isbn: string | null; qty: number; unit_price: number; discount_pct: number }>(
      `select l.book_id, b.title, b.author, b.isbn, l.qty, l.unit_price::float8 as unit_price, l.discount_pct::float8 as discount_pct
         from document_lines l join books b on b.id = l.book_id where l.document_id = $1 order by l.id`, [id]),
  ]);
  if (!d) notFound();
  const type = isDocType(d.type) ? d.type : "adjust";
  const t = DOC_TYPES[type];
  const priced = type === "receive" || type === "dispatch" || type === "return";
  const gross = lines.reduce((a, l) => a + Math.abs(l.qty) * l.unit_price, 0);
  const net = lines.reduce((a, l) => a + Math.abs(l.qty) * l.unit_price * (1 - l.discount_pct / 100), 0);
  const copies = lines.reduce((a, l) => a + Math.abs(l.qty), 0);
  const isVoid = d.status === "void";
  const pub = process.env.PUBLISHER_NAME || "প্রকাশনী";
  const pubAddr = process.env.PUBLISHER_ADDRESS || "";

  return (
    <>
      <div className="no-print">
        <PageHeader
          crumbs={[{ href: "/documents", label: "চালান ও লেনদেন" }]}
          title={<span className="mono">{d.doc_no}</span>}
          sub={<><TypeBadge type={type} /> {isVoid && <span className="badge tone-danger">বাতিল</span>} {date(d.doc_date)}</>}
          actions={<>
            <PrintButton />
            <Link className="btn btn-primary" href={`/documents/new?type=${type}`}><Icon name="plus" size={16} />নতুন {t.short}</Link>
          </>}
        />
        {saved && <div className="alert alert-ok"><Icon name="check" size={17} />{t.label} সেভ হয়েছে এবং স্টক হালনাগাদ হয়েছে।</div>}
        {isVoid && (
          <div className="alert alert-error"><Icon name="alert" size={17} />
            <span>এই চালান বাতিল করা হয়েছে {d.voided_by_name ? `${d.voided_by_name} দ্বারা ` : ""}{date(d.voided_at)} — কারণ: {d.void_reason}। স্টকে এর কোনো প্রভাব নেই।</span>
          </div>
        )}
      </div>

      <div className="grid-main">
        <article className="card invoice">
          <header className="invoice-head">
            <div>
              <div className="pub">{pub}</div>
              {pubAddr && <div className="small muted" style={{ maxWidth: 360 }}>{pubAddr}</div>}
            </div>
            <div className="doc-title">
              <b>{t.label}</b>
              <div className="mono">{d.doc_no}</div>
              <div className="small muted">তারিখ: {date(d.doc_date)}</div>
              {isVoid && <div className="void-stamp" style={{ marginTop: 6 }}>বাতিল</div>}
            </div>
          </header>

          <div className="invoice-parties">
            {d.party_name && (
              <div>
                <div className="label">{type === "receive" ? "প্রেস / সরবরাহকারী" : type === "return" ? "ফেরতদাতা" : "প্রাপক"}</div>
                <div style={{ fontWeight: 600 }}>{d.party_name}</div>
                {d.party_address && <div className="small">{d.party_address}</div>}
                {d.party_phone && <div className="small">{d.party_phone}</div>}
              </div>
            )}
            {d.from_name && <div><div className="label">যে লোকেশন থেকে</div><div style={{ fontWeight: 600 }}>{d.from_name}</div></div>}
            {d.to_name && <div><div className="label">{type === "adjust" ? "লোকেশন" : "যে লোকেশনে"}</div><div style={{ fontWeight: 600 }}>{d.to_name}</div></div>}
            {d.reference && <div><div className="label">রেফারেন্স</div><div className="mono">{d.reference}</div></div>}
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 36 }}>#</th><th>বই</th><th className="num">কপি</th>
                  {priced && <><th className="num">মূল্য</th><th className="num">ছাড়</th><th className="num">মোট</th></>}
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td className="muted">{i + 1}</td>
                    <td><Link href={`/books/${l.book_id}`} className="title">{l.title}</Link><div className="meta">{l.author}{l.isbn ? ` · ISBN ${l.isbn}` : ""}</div></td>
                    <td className="num">{type === "adjust" && l.qty > 0 ? "+" : type === "adjust" ? "−" : ""}{num(Math.abs(l.qty))}</td>
                    {priced && <>
                      <td className="num">{price(l.unit_price)}</td>
                      <td className="num">{l.discount_pct ? `${l.discount_pct}%` : "—"}</td>
                      <td className="num">{price(Math.abs(l.qty) * l.unit_price * (1 - l.discount_pct / 100))}</td>
                    </>}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>মোট</td><td className="num">{num(copies)}</td>
                  {priced && <><td className="num">{price(gross)}</td><td className="num">−{price(gross - net)}</td><td className="num">{tk(net)}</td></>}
                </tr>
              </tfoot>
            </table>
          </div>
          {d.note && <p style={{ marginTop: 16 }}><span className="muted">নোট: </span>{d.note}</p>}
          <div className="signs print-only">
            <div>প্রস্তুতকারী</div><div>{type === "dispatch" ? "প্রাপকের স্বাক্ষর" : "গ্রহীতা"}</div><div>অনুমোদনকারী</div>
          </div>
        </article>

        <aside className="stack no-print">
          <section className="card">
            <div className="card-head"><h2>বিবরণ</h2></div>
            <div className="card-body">
              <dl className="dl">
                <dt>অবস্থা</dt><dd>{isVoid ? <span className="badge tone-danger">বাতিল</span> : <span className="badge tone-in">পোস্টেড</span>}</dd>
                <dt>টাইটেল</dt><dd>{num(lines.length)}</dd>
                <dt>কপি</dt><dd>{num(copies)}</dd>
                {priced && <><dt>নিট মূল্য</dt><dd>{tk(net)}</dd></>}
                <dt>লিখেছেন</dt><dd>{d.created_by_name ?? "—"}</dd>
                <dt>সময়</dt><dd>{date(d.created_at)}</dd>
              </dl>
            </div>
            {!isVoid && user.role === "admin" && (
              <div className="card-foot"><VoidForm action={voidDocument.bind(null, id)} /></div>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}

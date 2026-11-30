import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/ClientBits";
import { ShareInvoice } from "@/components/ShareInvoice";
import { Icon } from "@/components/Icon";
import { PageHeader, TypeBadge } from "@/components/ui";
import { deleteDocument, voidDocument } from "@/lib/actions/documents";
import { requireUser } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { date, num, price, tk } from "@/lib/format";
import { DOC_TYPES, isDocType, sp, type SearchParams } from "@/lib/constants";
import { getOrg } from "@/lib/org";
import { VoidForm } from "./VoidForm";
import { DeleteForm } from "./DeleteForm";

export const metadata = { title: "চালান" };

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const user = await requireUser();
  const id = Number((await params).id);
  const sq = await searchParams;
  const saved = sp(sq.saved) === "1";
  const updated = sp(sq.updated) === "1";
  if (!Number.isInteger(id)) notFound();
  const [d, lines, charges] = await Promise.all([
    one(`select d.*, p.name as party_name, p.phone as party_phone, p.address as party_address,
                fl.name as from_name, tl.name as to_name, cu.name as created_by_name, vu.name as voided_by_name,
                uu.name as updated_by_name
           from documents d
           left join parties p on p.id = d.party_id
           left join locations fl on fl.id = d.from_location_id
           left join locations tl on tl.id = d.to_location_id
           left join users cu on cu.id = d.created_by
           left join users vu on vu.id = d.voided_by
           left join users uu on uu.id = d.updated_by
          where d.id = $1`, [id]),
    query<{ book_id: number; title: string; author: string; isbn: string | null; qty: number; unit_price: number; discount_pct: number; sale_price: number }>(
      `select l.book_id, b.title, b.author, b.isbn, l.qty, l.unit_price::float8 as unit_price,
              l.discount_pct::float8 as discount_pct, l.sale_price::float8 as sale_price
         from document_lines l join books b on b.id = l.book_id where l.document_id = $1 order by l.id`, [id]),
    query<{ label: string; amount: number }>(
      `select label, amount::float8 as amount from document_charges where document_id = $1 order by id`, [id]),
  ]);
  if (!d) notFound();
  const type = isDocType(d.type) ? d.type : "adjust";
  const t = DOC_TYPES[type];
  const priced = type === "receive" || type === "dispatch" || type === "return";
  const isSale = type === "dispatch" || type === "return";
  const pct = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));
  const gross = lines.reduce((a, l) => a + Math.abs(l.qty) * l.unit_price, 0);
  const net = lines.reduce((a, l) => a + Math.abs(l.qty) * l.sale_price, 0);
  const chargesTotal = charges.reduce((a, c) => a + c.amount, 0);
  const payable = net + chargesTotal;
  const copies = lines.reduce((a, l) => a + Math.abs(l.qty), 0);
  const isVoid = d.status === "void";
  const org = await getOrg();
  const contact = [org.phone && `ফোন: ${org.phone}`, org.email, org.website?.replace(/^https?:\/\//, "")].filter(Boolean).join(" · ");
  const ids = [org.trade_license && `ট্রেড লাইসেন্স: ${org.trade_license}`, org.bin && `BIN: ${org.bin}`].filter(Boolean).join(" · ");

  return (
    <>
      <div className="no-print">
        <PageHeader
          crumbs={[{ href: "/documents", label: "চালান ও লেনদেন" }]}
          title={<span className="mono">{d.doc_no}</span>}
          sub={<><TypeBadge type={type} /> {isVoid && <span className="badge tone-danger">বাতিল</span>} {date(d.doc_date)}</>}
          actions={<>
            <ShareInvoice targetId="invoice" fileName={d.doc_no} phone={d.party_phone}
              text={`${org.displayName} — ${t.label} ${d.doc_no}, তারিখ ${date(d.doc_date)}${priced ? `, ${isSale && type !== "return" ? "প্রদেয়" : "মোট"} ${tk(payable)}` : ""}`} />
            <PrintButton />
            <Link className="btn btn-primary" href={`/documents/new?type=${type}`}><Icon name="plus" size={16} />নতুন {t.short}</Link>
          </>}
        />
        {updated && <div className="alert alert-ok"><Icon name="check" size={17} />চালান এডিট হয়েছে এবং স্টক নতুন করে হিসাব হয়েছে।</div>}
        {saved && <div className="alert alert-ok"><Icon name="check" size={17} />{t.label} সেভ হয়েছে এবং স্টক হালনাগাদ হয়েছে।</div>}
        {isVoid && (
          <div className="alert alert-error"><Icon name="alert" size={17} />
            <span>এই চালান বাতিল করা হয়েছে {d.voided_by_name ? `${d.voided_by_name} দ্বারা ` : ""}{date(d.voided_at)} — কারণ: {d.void_reason}। স্টকে এর কোনো প্রভাব নেই।</span>
          </div>
        )}
      </div>

      <div className="grid-main">
        <article className="card invoice" id="invoice">
          <header className="invoice-head">
            <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
              {org.logo && <img className="invoice-logo" src={org.logo} alt="" />}
              <div>
                <div className="pub">{org.displayName}</div>
                {org.tagline && <div className="small">{org.tagline}</div>}
                {org.address && <div className="small muted" style={{ maxWidth: 380, whiteSpace: "pre-line" }}>{org.address}</div>}
                {contact && <div className="small muted">{contact}</div>}
                {ids && <div className="small muted">{ids}</div>}
              </div>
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
                  <th style={{ width: 36 }}>#</th><th>বই</th><th className="num">সংখ্যা</th>
                  {isSale && <><th className="num">মুদ্রিত মূল্য</th><th className="num">ছাড় %</th><th className="num">বিক্রয় মূল্য</th></>}
                  {type === "receive" && <th className="num">প্রতি কপি দর</th>}
                  {priced && <th className="num">মোট মূল্য</th>}
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td className="muted">{i + 1}</td>
                    <td><Link href={`/books/${l.book_id}`} className="title">{l.title}</Link><div className="meta">{l.author}{l.isbn ? ` · ISBN ${l.isbn}` : ""}</div></td>
                    <td className="num">{type === "adjust" && l.qty > 0 ? "+" : type === "adjust" ? "−" : ""}{num(Math.abs(l.qty))}</td>
                    {isSale && <>
                      <td className="num">{price(l.unit_price)}</td>
                      <td className="num">{l.discount_pct ? `${pct(l.discount_pct)}%` : "—"}</td>
                      <td className="num">{price(l.sale_price)}</td>
                    </>}
                    {type === "receive" && <td className="num">{price(l.sale_price)}</td>}
                    {priced && <td className="num"><b>{price(Math.abs(l.qty) * l.sale_price)}</b></td>}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>মোট</td><td className="num">{num(copies)}</td>
                  {isSale && <td colSpan={3} />}
                  {type === "receive" && <td />}
                  {priced && <td className="num">{price(net)}</td>}
                </tr>
              </tfoot>
            </table>
          </div>
          {(isSale || charges.length > 0) && (
            <div className="invoice-sum">
              {isSale && <>
                <div><span>মুদ্রিত মূল্যে মোট</span><span>{price(gross)}</span></div>
                <div><span>মোট ছাড়</span><span>−{price(gross - net)}</span></div>
              </>}
              {charges.length > 0 && <div><span>বইয়ের মোট</span><span>{price(net)}</span></div>}
              {charges.map((c, i) => (
                <div key={i}><span>{c.label}</span><span>{c.amount < 0 ? "−" : "+"}{price(Math.abs(c.amount))}</span></div>
              ))}
              <div className="grand"><span>{type === "return" ? "ফেরত মূল্য" : type === "receive" ? "মোট বিল" : "প্রদেয় মোট"}</span><span>{price(payable)}</span></div>
            </div>
          )}
          {d.note && <p style={{ marginTop: 16 }}><span className="muted">নোট: </span>{d.note}</p>}
          {org.invoice_note && <div className="invoice-foot">{org.invoice_note}</div>}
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
                {priced && <><dt>{charges.length ? "প্রদেয় (চার্জসহ)" : "নিট মূল্য"}</dt><dd>{tk(payable)}</dd></>}
                <dt>লিখেছেন</dt><dd>{d.created_by_name ?? "—"}</dd>
                <dt>সময়</dt><dd>{date(d.created_at)}</dd>
                {d.updated_at && <><dt>শেষ এডিট</dt><dd>{d.updated_by_name ?? "—"}, {date(d.updated_at)}</dd></>}
              </dl>
            </div>
            {user.role === "admin" && (
              <div className="card-foot stack" style={{ gap: 8 }}>
                {!isVoid && <Link className="btn btn-block" href={`/documents/${id}/edit`}><Icon name="edit" size={16} />চালান এডিট করুন</Link>}
                {!isVoid && <VoidForm action={voidDocument.bind(null, id)} />}
                <DeleteForm action={deleteDocument.bind(null, id)} docNo={d.doc_no} />
              </div>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}

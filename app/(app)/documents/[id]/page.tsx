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
import { DOC_TYPES, PAY_METHODS, balanceLabel, isDocType, sp, type SearchParams } from "@/lib/constants";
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
  const [d, lines, charges, pays, st, afterPays] = await Promise.all([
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
    query<{ book_id: number; title: string; author: string; isbn: string | null; qty: number; unit_price: number; discount_pct: number; sale_price: number; own: boolean; unit_cost: number }>(
      `select l.book_id, b.title, b.author, b.isbn, l.qty, l.unit_price::float8 as unit_price,
              l.discount_pct::float8 as discount_pct, l.sale_price::float8 as sale_price,
              (b.producer_id is not null and b.producer_id = d.party_id and d.type in ('dispatch','return')) as own,
              coalesce(l.unit_cost, b.cost)::float8 as unit_cost
         from document_lines l join books b on b.id = l.book_id join documents d on d.id = l.document_id
        where l.document_id = $1 order by l.id`, [id]),
    query<{ label: string; amount: number }>(
      `select label, amount::float8 as amount from document_charges where document_id = $1 order by id`, [id]),
    query<{ id: number; pay_no: string; pay_date: string; amount: number; waiver: number; method: string; direction: string; with_doc: boolean }>(
      `select id, pay_no, pay_date, amount::float8 as amount, waiver::float8 as waiver, method, direction, with_doc
         from payments where document_id = $1 order by with_doc desc, pay_date, id`, [id]),
    one<{ due: number | null; balance: number | null }>(
      `with d as (select party_id from documents where id = $1)
       select (select s.due::float8 from invoice_status s where s.party_id = (select party_id from d) and s.id = $1) as due,
              (select balance::float8 from party_balances where party_id = (select party_id from d)) as balance`, [id]),
    // চালানের পরে পার্টির সাধারণ আদায় (কোনো চালানে যুক্ত নয়) — বাকি কীভাবে কমল তা দেখাতে
    query<{ id: number; pay_no: string; pay_date: string; amount: number }>(
      `select pm.id, pm.pay_no, pm.pay_date, (pm.amount + pm.waiver)::float8 as amount
         from payments pm join documents d on d.id = $1
        where pm.party_id = d.party_id and pm.document_id is null and pm.pay_date >= d.doc_date
          and pm.direction = case d.type when 'dispatch' then 'in' else 'out' end
        order by pm.pay_date, pm.id limit 4`, [id]),
  ]);
  if (!d) notFound();
  const type = isDocType(d.type) ? d.type : "adjust";
  const t = DOC_TYPES[type];
  const priced = type === "receive" || type === "dispatch" || type === "return";
  const isSale = type === "dispatch" || type === "return";
  const isGift = type === "gift";
  const onAccount = Boolean(d?.on_account) && priced;
  const pct = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));
  const gross = lines.reduce((a, l) => a + (l.own ? 0 : Math.abs(l.qty) * l.unit_price), 0);
  const net = lines.reduce((a, l) => a + Math.abs(l.qty) * l.sale_price, 0);
  const chargesTotal = charges.reduce((a, c) => a + c.amount, 0);
  const payable = net + chargesTotal;
  const paidHere = pays.reduce((a, p) => a + p.amount, 0);
  // টাকার হিসাব: চালানের সাথে নেওয়া টাকা, পরে এই চালানের জন্য নেওয়া আদায়, আর বাকিটা অন্য আদায় থেকে সমন্বয়
  const withDoc = pays.filter((p) => p.with_doc);
  const later = pays.filter((p) => !p.with_doc);
  const linkedSettled = pays.reduce((a, p) => a + p.amount + p.waiver, 0);
  const due = st?.due ?? null;
  const balance = st?.balance ?? 0;
  const otherSettled = due !== null ? Math.max(0, payable - linkedSettled - due) : 0;
  const payCol = type === "dispatch" ? "আদায়" : "পরিশোধ";
  const statusBadge = !onAccount || payable <= 0 || (type !== "dispatch" && type !== "receive") ? null
    : due === null || due <= 0.004 ? <span className="badge tone-ok">পরিশোধিত</span>
    : due < payable - 0.004 ? <span className="badge tone-warn">আংশিক বাকি {tk(due)}</span>
    : <span className="badge tone-danger">বাকি {tk(due)}</span>;
  const giftValue = isGift ? lines.reduce((a, l) => a + l.qty * l.unit_price, 0) : 0;
  const costValue = lines.reduce((a, l) => a + Math.abs(l.qty) * l.unit_cost, 0);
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
          sub={<><TypeBadge type={type} /> {isVoid && <span className="badge tone-danger">বাতিল</span>} {statusBadge} {date(d.doc_date)}</>}
          actions={<>
            <ShareInvoice targetId="invoice" fileName={d.doc_no} phone={d.party_phone}
              text={`${org.displayName} — ${t.label} ${d.doc_no}, তারিখ ${date(d.doc_date)}${priced ? `, ${type === "dispatch" ? "প্রদেয়" : "মোট"} ${tk(payable)}` : ""}${type === "dispatch" && due ? `, বাকি ${tk(due)}` : ""}`} />
            <PrintButton />
            {onAccount && !isVoid && d.party_id && due !== null && due > 0.004 && (type === "dispatch" || type === "receive") && (
              <Link className="btn" href={`/payments/new?dir=${type === "dispatch" ? "in" : "out"}&party=${d.party_id}&doc=${id}`}>
                <Icon name="wallet" size={16} />{type === "dispatch" ? "বাকি আদায়" : "বাকি পরিশোধ"}
              </Link>
            )}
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
                <div className="label">{type === "receive" ? "প্রেস / সরবরাহকারী" : type === "return" ? "ফেরতদাতা" : isGift ? "উপহার প্রাপক" : "প্রাপক"}</div>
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
                  {isGift && <><th className="num">মুদ্রিত মূল্য</th><th className="num">মোট (মুদ্রিত মূল্যে)</th></>}
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td className="muted">{i + 1}</td>
                    <td>
                      <Link href={`/books/${l.book_id}`} className="title">{l.title}</Link>
                      <div className="meta">{l.author}{l.isbn ? ` · ISBN ${l.isbn}` : ""}{l.own ? " · উৎপাদকের নিজস্ব বই — মূল্য নেই" : ""}</div>
                    </td>
                    <td className="num">{type === "adjust" && l.qty > 0 ? "+" : type === "adjust" ? "−" : ""}{num(Math.abs(l.qty))}</td>
                    {isSale && <>
                      <td className="num">{price(l.unit_price)}</td>
                      <td className="num">{l.own ? "—" : l.discount_pct ? `${pct(l.discount_pct)}%` : "—"}</td>
                      <td className="num">{price(l.sale_price)}</td>
                    </>}
                    {type === "receive" && <td className="num">{price(l.sale_price)}</td>}
                    {priced && <td className="num"><b>{price(Math.abs(l.qty) * l.sale_price)}</b></td>}
                    {isGift && <><td className="num">{price(l.unit_price)}</td><td className="num">{price(l.qty * l.unit_price)}</td></>}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>মোট</td><td className="num">{num(copies)}</td>
                  {isSale && <td colSpan={3} />}
                  {type === "receive" && <td />}
                  {priced && <td className="num">{price(net)}</td>}
                  {isGift && <><td /><td className="num">{price(giftValue)}</td></>}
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
              {onAccount && type === "return" && paidHere > 0 && <div><span>নগদ ফেরত</span><span>−{price(paidHere)}</span></div>}
              {onAccount && type !== "return" && withDoc.map((p) => (
                <div key={p.id}><span>{type === "dispatch" ? "চালানের সাথে নগদ" : "চালানের সাথে পরিশোধ"} <span className="small muted">({PAY_METHODS[p.method] ?? p.method})</span></span><span>−{price(p.amount)}</span></div>
              ))}
              {onAccount && type !== "return" && later.map((p) => (
                <div key={p.id}>
                  <span>{payCol} <span className="mono small">{p.pay_no}</span> <span className="small muted">· {date(p.pay_date)}{p.waiver > 0 ? ` · মওকুফ ${tk(p.waiver)}` : ""}</span></span>
                  <span>−{price(p.amount + p.waiver)}</span>
                </div>
              ))}
              {onAccount && type !== "return" && otherSettled > 0.004 && (
                <div>
                  <span>
                    পরবর্তী {payCol} থেকে সমন্বয়
                    {afterPays.length > 0 && (
                      <span className="small muted" style={{ display: "block" }}>
                        {afterPays.map((p) => `${p.pay_no} (${date(p.pay_date)}) ${tk(p.amount)}`).join(" · ")}
                      </span>
                    )}
                  </span>
                  <span>−{price(otherSettled)}</span>
                </div>
              )}
              {onAccount && due !== null && (type === "dispatch" || type === "receive") && (
                <div style={{ fontWeight: 700 }}><span>এই চালানে বাকি</span><span>{price(due)}</span></div>
              )}
              {onAccount && type === "dispatch" && Math.abs(balance) > 0.004 && (
                <div className="small"><span>পার্টির মোট {balanceLabel(balance)}</span><span>{price(Math.abs(balance))}</span></div>
              )}
            </div>
          )}
          {!onAccount && priced && d.party_id && type === "receive" && (
            <p className="small muted" style={{ marginTop: 12 }}>উৎপাদকের কনসাইনমেন্ট — এই গ্রহণে কোনো দেনা হয়নি।</p>
          )}
          {isGift && <p className="small muted" style={{ marginTop: 12 }}>উপহার / সৌজন্য কপি — বিনামূল্যে প্রদত্ত।</p>}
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
                {priced && <><dt>{charges.length ? "মোট (চার্জসহ)" : "নিট মূল্য"}</dt><dd>{tk(payable)}</dd></>}
                {statusBadge && <><dt>পরিশোধ</dt><dd>{statusBadge}</dd></>}
                {isGift && <><dt>উৎপাদন মূল্য</dt><dd><b>{tk(costValue)}</b></dd><dt>মুদ্রিত মূল্যে</dt><dd>{tk(giftValue)}</dd></>}
                {type === "dispatch" && payable > 0 && <><dt>উৎপাদন খরচ</dt><dd>{tk(costValue)} <span className="muted small">· লাভ {tk(net - costValue)}</span></dd></>}
                <dt>লিখেছেন</dt><dd>{d.created_by_name ?? "—"}</dd>
                <dt>সময়</dt><dd>{date(d.created_at)}</dd>
                {d.updated_at && <><dt>শেষ এডিট</dt><dd>{d.updated_by_name ?? "—"}, {date(d.updated_at)}</dd></>}
              </dl>
            </div>
            {onAccount && !isVoid && d.party_id && (
              <div className="card-body" style={{ borderTop: "1px solid var(--border)" }}>
                <h3 style={{ marginBottom: 8 }}>{type === "dispatch" ? "এই চালানের আদায়" : type === "receive" ? "এই চালানের পরিশোধ" : "নগদ ফেরত"}</h3>
                {pays.length === 0 ? <p className="small muted">এই চালানে সরাসরি কোনো টাকা লেনদেন হয়নি।</p> : (
                  <ul className="plain-list">
                    {pays.map((p) => (
                      <li key={p.id}>
                        <Link className="link mono" href={`/payments/${p.id}`}>{p.pay_no}</Link>
                        <span className="muted small"> {date(p.pay_date)} · {PAY_METHODS[p.method] ?? p.method}</span>
                        <b style={{ float: "right" }}>{tk(p.amount + p.waiver)}</b>
                      </li>
                    ))}
                  </ul>
                )}
                {(type === "dispatch" || type === "receive") && (due ?? 0) > 0.004 && (
                  <Link className="btn btn-primary btn-block" style={{ marginTop: 10 }}
                    href={`/payments/new?dir=${type === "dispatch" ? "in" : "out"}&party=${d.party_id}`}>
                    <Icon name="wallet" size={16} />{type === "dispatch" ? "বাকি আদায় নিন" : "বাকি পরিশোধ করুন"}
                  </Link>
                )}
                <p className="hint">আদায় সবসময় পার্টির সবচেয়ে পুরনো বাকি থেকে শোধ হয়।</p>
              </div>
            )}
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

import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { ShareInvoice } from "@/components/ShareInvoice";
import { PageHeader } from "@/components/ui";
import { deletePayment } from "@/lib/actions/payments";
import { requireUser } from "@/lib/auth";
import { date, price, tk } from "@/lib/format";
import { getOrg } from "@/lib/org";
import { receiptInfo } from "@/lib/receipt";
import { PAY_METHODS, balanceLabel, sp, type SearchParams } from "@/lib/constants";
import { DeletePaymentForm } from "./DeletePaymentForm";

export const metadata = { title: "রসিদ" };

export default async function PaymentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const user = await requireUser();
  const id = Number((await params).id);
  const saved = sp((await searchParams).saved) === "1";
  if (!Number.isInteger(id)) notFound();
  const [p, org] = await Promise.all([receiptInfo(id), getOrg()]);
  if (!p) notFound();
  const isIn = p.direction === "in";
  const title = isIn ? "টাকা প্রাপ্তির রসিদ" : "পরিশোধ ভাউচার";
  const contact = [org.phone && `ফোন: ${org.phone}`, org.email].filter(Boolean).join(" · ");
  const bal = p.balance_now;
  // রসিদের সময়ের হিসাব: আগে কত ছিল → কত নেওয়া/দেওয়া হলো → কত রইল
  const owe = (b: number) => (isIn ? b : -b); // আদায়ে পার্টির পাওনা, পরিশোধে আমাদের দেনা ধনাত্মক দেখায়
  const before = owe(p.balance_before), after = owe(p.balance_after);
  const dueWord = isIn ? "বকেয়া" : "দেনা";

  return (
    <>
      <div className="no-print">
        <PageHeader
          crumbs={[{ href: "/payments", label: "আদায় ও পরিশোধ" }]}
          title={<span className="mono">{p.pay_no}</span>}
          sub={<><span className={`badge ${isIn ? "tone-in" : "tone-out"}`}>{isIn ? "আদায়" : "পরিশোধ"}</span> {date(p.pay_date)}</>}
          actions={<>
            <ShareInvoice targetId="invoice" fileName={p.pay_no} phone={p.party_phone}
              text={`${org.displayName} — ${title} ${p.pay_no}, তারিখ ${date(p.pay_date)}: ${isIn ? "গৃহীত" : "প্রদত্ত"} ${tk(p.amount)}${p.waiver ? `, মওকুফ ${tk(p.waiver)}` : ""}${p.doc_no ? ` (চালান ${p.doc_no})` : ""}। ${after > 0.004 ? `${dueWord} রইল ${tk(after)}` : "সম্পূর্ণ পরিশোধিত"}`} />
            <PrintButton />
          </>}
        />
        {saved && <div className="alert alert-ok"><Icon name="check" size={17} />{isIn ? "আদায়" : "পরিশোধ"} সেভ হয়েছে, পার্টির হিসাব হালনাগাদ হয়েছে।</div>}
      </div>
      <div className="grid-main">
        <article className="card invoice" id="invoice">
          <header className="invoice-head">
            <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
              {org.logo && <img className="invoice-logo" src={org.logo} alt="" />}
              <div>
                <div className="pub">{org.displayName}</div>
                {org.address && <div className="small muted" style={{ maxWidth: 380, whiteSpace: "pre-line" }}>{org.address}</div>}
                {contact && <div className="small muted">{contact}</div>}
              </div>
            </div>
            <div className="doc-title">
              <b>{title}</b>
              <div className="mono">{p.pay_no}</div>
              <div className="small muted">তারিখ: {date(p.pay_date)}</div>
            </div>
          </header>
          <div className="invoice-parties">
            <div>
              <div className="label">{isIn ? "যার কাছ থেকে গৃহীত" : "যাকে প্রদত্ত"}</div>
              <div style={{ fontWeight: 600 }}>{p.party_name}</div>
              {p.party_address && <div className="small">{p.party_address}</div>}
              {p.party_phone && <div className="small">{p.party_phone}</div>}
            </div>
            <div>
              <div className="label">মাধ্যম</div>
              <div style={{ fontWeight: 600 }}>{PAY_METHODS[p.method] ?? p.method}</div>
              {p.reference && <div className="small mono">{p.reference}</div>}
            </div>
            {p.doc_no && (
              <div>
                <div className="label">{p.with_doc ? "চালান" : "যে চালানের বাকি"}</div>
                <div className="mono">{p.doc_no}</div>
                {p.doc_date && <div className="small muted">{date(p.doc_date)}{p.doc_total ? ` · মোট ${tk(p.doc_total)}` : ""}</div>}
              </div>
            )}
          </div>
          <div className="invoice-sum" style={{ width: "min(440px, 100%)" }}>
            <div><span>আগের {dueWord}</span><span>{before < -0.004 ? `অগ্রিম ${price(-before)}` : price(Math.max(0, before))}</span></div>
            <div style={{ fontWeight: 700, fontSize: 16 }}><span>{isIn ? "গৃহীত টাকা" : "প্রদত্ত টাকা"}</span><span>{price(p.amount)}</span></div>
            {p.waiver > 0 && <div><span>মওকুফ</span><span>{price(p.waiver)}</span></div>}
            <div className="grand">
              <span>{after < -0.004 ? "অগ্রিম জমা" : `${dueWord} রইল`}</span>
              <span>{after > 0.004 || after < -0.004 ? price(Math.abs(after)) : "৳0 — সম্পূর্ণ পরিশোধিত"}</span>
            </div>
            {p.doc_no && p.doc_due_now !== null && (
              <div className="small"><span>চালান {p.doc_no}-এ এখন বাকি</span><span>{price(p.doc_due_now)}</span></div>
            )}
            {Math.abs(bal - p.balance_after) > 0.004 && (
              <div className="small"><span>আজ পর্যন্ত পার্টির {balanceLabel(bal)}</span><span>{price(Math.abs(bal))}</span></div>
            )}
          </div>
          {p.note && <p style={{ marginTop: 16 }}><span className="muted">নোট: </span>{p.note}</p>}
          <div className="signs print-only">
            <div>{isIn ? "প্রদানকারী" : "গ্রহীতা"}</div><div>হিসাবরক্ষক</div><div>অনুমোদনকারী</div>
          </div>
        </article>
        <aside className="stack no-print">
          <section className="card">
            <div className="card-head"><h2>বিবরণ</h2></div>
            <div className="card-body">
              <dl className="dl">
                <dt>পার্টি</dt><dd><Link className="link" href={`/parties/${p.party_id}`}>{p.party_name}</Link></dd>
                <dt>বর্তমান</dt><dd>{balanceLabel(bal)} {tk(Math.abs(bal))}</dd>
                <dt>লিখেছেন</dt><dd>{p.created_by_name ?? "—"}</dd>
                <dt>সময়</dt><dd>{date(p.created_at)}</dd>
              </dl>
            </div>
            <div className="card-foot stack" style={{ gap: 8 }}>
              <Link className="btn btn-block" href={`/payments/new?dir=${p.direction}&party=${p.party_id}`}><Icon name="plus" size={16} />একই পার্টির আরেকটি</Link>
              {user.role === "admin" && <DeletePaymentForm action={deletePayment.bind(null, id)} no={p.pay_no} />}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

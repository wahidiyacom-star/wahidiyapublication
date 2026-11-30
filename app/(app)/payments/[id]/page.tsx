import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { ShareInvoice } from "@/components/ShareInvoice";
import { PageHeader } from "@/components/ui";
import { deletePayment } from "@/lib/actions/payments";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { date, price, tk } from "@/lib/format";
import { getOrg } from "@/lib/org";
import { PAY_METHODS, balanceLabel, sp, type SearchParams } from "@/lib/constants";
import { DeletePaymentForm } from "./DeletePaymentForm";

export const metadata = { title: "রসিদ" };

export default async function PaymentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const user = await requireUser();
  const id = Number((await params).id);
  const saved = sp((await searchParams).saved) === "1";
  if (!Number.isInteger(id)) notFound();
  const [p, org] = await Promise.all([
    one(`select pm.*, pm.amount::float8 as amount, pm.waiver::float8 as waiver,
                pa.name as party_name, pa.phone as party_phone, pa.address as party_address,
                d.doc_no, u.name as created_by_name, coalesce(b.balance, 0)::float8 as balance
           from payments pm join parties pa on pa.id = pm.party_id
           left join documents d on d.id = pm.document_id
           left join users u on u.id = pm.created_by
           left join party_balances b on b.party_id = pm.party_id
          where pm.id = $1`, [id]),
    getOrg(),
  ]);
  if (!p) notFound();
  const isIn = p.direction === "in";
  const title = isIn ? "টাকা প্রাপ্তির রসিদ" : "পরিশোধ ভাউচার";
  const contact = [org.phone && `ফোন: ${org.phone}`, org.email].filter(Boolean).join(" · ");
  const bal = Number(p.balance);

  return (
    <>
      <div className="no-print">
        <PageHeader
          crumbs={[{ href: "/payments", label: "আদায় ও পরিশোধ" }]}
          title={<span className="mono">{p.pay_no}</span>}
          sub={<><span className={`badge ${isIn ? "tone-in" : "tone-out"}`}>{isIn ? "আদায়" : "পরিশোধ"}</span> {date(p.pay_date)}</>}
          actions={<>
            <ShareInvoice targetId="invoice" fileName={p.pay_no} phone={p.party_phone}
              text={`${org.displayName} — ${title} ${p.pay_no}: ${tk(p.amount)}${p.waiver ? `, মওকুফ ${tk(p.waiver)}` : ""}। বর্তমান ${balanceLabel(bal)} ${tk(Math.abs(bal))}`} />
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
            {p.doc_no && <div><div className="label">চালান</div><div className="mono">{p.doc_no}</div></div>}
          </div>
          <div className="invoice-sum" style={{ width: "min(420px, 100%)" }}>
            <div className="grand"><span>{isIn ? "গৃহীত টাকা" : "প্রদত্ত টাকা"}</span><span>{price(p.amount)}</span></div>
            {p.waiver > 0 && <div><span>মওকুফ</span><span>{price(p.waiver)}</span></div>}
            {p.waiver > 0 && <div><span>মোট সমন্বয়</span><span>{price(p.amount + p.waiver)}</span></div>}
            <div className="small"><span>পার্টির বর্তমান {balanceLabel(bal)}</span><span>{price(Math.abs(bal))}</span></div>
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

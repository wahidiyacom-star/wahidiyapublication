import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader, TypeBadge } from "@/components/ui";
import { deleteParty, setPartyActive } from "@/lib/actions/masters";
import { requireUser } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { date, num, price, tk } from "@/lib/format";
import { listDocuments, producerBooks } from "@/lib/queries";
import { PARTY_KINDS, sp, type SearchParams } from "@/lib/constants";
import { PartyForm } from "../PartyForm";

export const metadata = { title: "পার্টি" };

export default async function PartyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const user = await requireUser();
  const id = Number((await params).id);
  const s = await searchParams;
  if (!Number.isInteger(id)) notFound();
  const p = await one(`select *, default_discount::float8 as default_discount from parties where id = $1`, [id]);
  if (!p) notFound();

  if (sp(s.edit) === "1") {
    return (
      <>
        <PageHeader title="পার্টি এডিট" crumbs={[{ href: "/parties", label: "পার্টি" }, { href: `/parties/${id}`, label: p.name }]} />
        <div style={{ maxWidth: 860 }}><PartyForm party={p} /></div>
      </>
    );
  }

  const isProducer = p.kind === "producer";
  const [sum, docs, own, ledger, balRow] = await Promise.all([
    one<{ out_copies: number; out_value: number; ret_copies: number; ret_value: number; in_copies: number; in_value: number }>(
      `select coalesce(sum(l.qty) filter (where d.type='dispatch'),0)::int as out_copies,
              coalesce(sum(l.qty*l.sale_price) filter (where d.type='dispatch'),0)::float8 as out_value,
              coalesce(sum(l.qty) filter (where d.type='return'),0)::int as ret_copies,
              coalesce(sum(l.qty*l.sale_price) filter (where d.type='return'),0)::float8 as ret_value,
              coalesce(sum(l.qty) filter (where d.type='receive'),0)::int as in_copies,
              coalesce(sum(l.qty*l.sale_price) filter (where d.type='receive'),0)::float8 as in_value
         from documents d join document_lines l on l.document_id = d.id
        where d.party_id = $1 and d.status = 'posted'`, [id]),
    listDocuments({ party: String(id), limit: 20, offset: 0 }),
    isProducer ? producerBooks(id) : Promise.resolve([]),
    query<{ entry_date: string; source: string; source_id: number; ref_no: string; kind: string; amount: number; running: number }>(
      `select * from (
         select entry_date, source, source_id, ref_no, kind, amount::float8 as amount,
                (sum(amount) over (order by entry_date, sort_id))::float8 as running, sort_id
           from party_ledger where party_id = $1
       ) x order by entry_date desc, sort_id desc limit 100`, [id]),
    one<{ balance: number }>(`select coalesce((select balance from party_balances where party_id = $1), 0)::float8 as balance`, [id]),
  ]);
  const balance = balRow?.balance ?? 0;
  const t = sum!;
  const isPress = p.kind === "press" || isProducer;
  const ownTotals = own.reduce((a, b) => ({
    stock: a.stock + b.stock, stockValue: a.stockValue + Math.max(0, b.stock) * b.cost,
    other: a.other + b.other_copies, otherValue: a.otherValue + b.other_value,
    self: a.self + b.own_copies, gift: a.gift + b.gift_copies, consign: a.consign + b.consign,
  }), { stock: 0, stockValue: 0, other: 0, otherValue: 0, self: 0, gift: 0, consign: 0 });

  return (
    <>
      <PageHeader
        crumbs={[{ href: "/parties", label: "পার্টি" }]}
        title={<>{p.name} {!p.active && <span className="badge plain tone-neutral" style={{ verticalAlign: "middle" }}>নিষ্ক্রিয়</span>}</>}
        sub={PARTY_KINDS[p.kind]}
        actions={<>
          <Link className="btn" href={`/parties/${id}?edit=1`}><Icon name="edit" size={16} />এডিট</Link>
          <Link className="btn btn-primary" href={`/documents/new?type=${isPress ? "receive" : "dispatch"}&party=${id}`}><Icon name="plus" size={16} />{isPress ? "মুদ্রণ গ্রহণ" : "বিক্রয় চালান"}</Link>
        </>}
      />
      {sp(s.err) === "used" && <div className="alert alert-warn"><Icon name="alert" size={17} />এই পার্টির চালান আছে, তাই মোছা যাবে না। নিষ্ক্রিয় করে রাখুন।</div>}

      <div className="stats">
        <div className={`card stat ${balance > 0.004 ? "is-alert" : ""}`}>
          <div className="label"><Icon name="wallet" size={15} />{balance > 0.004 ? "পার্টির কাছে পাওনা" : balance < -0.004 ? "পার্টির কাছে দেনা" : "হিসাব"}</div>
          <div className="value">{tk(Math.abs(balance))}</div>
          <div className="foot actions" style={{ gap: 6, marginTop: 6 }}>
            <Link className="btn btn-sm" href={`/payments/new?dir=in&party=${id}`}>আদায়</Link>
            <Link className="btn btn-sm" href={`/payments/new?dir=out&party=${id}`}>পরিশোধ</Link>
          </div>
        </div>
        {isPress || t.in_copies > 0 ? (
          <div className="card stat"><div className="label">মুদ্রণ গ্রহণ</div><div className="value">{num(t.in_copies)}</div><div className="foot">মোট বিল {tk(t.in_value)}</div></div>
        ) : null}
        <div className="card stat"><div className="label">{isProducer ? "উৎপাদককে প্রদান" : "বিক্রয় প্রেরণ"}</div><div className="value">{num(t.out_copies)}</div><div className="foot">{tk(t.out_value)}</div></div>
        <div className="card stat"><div className="label">{isProducer ? "উৎপাদকের ফেরত" : "ফেরত"}</div><div className="value">{num(t.ret_copies)}</div><div className="foot">{tk(t.ret_value)}{t.out_copies ? ` · ${Math.round((t.ret_copies / t.out_copies) * 100)}% ফেরত হার` : ""}</div></div>
        <div className="card stat"><div className="label">{isProducer ? "উৎপাদককে নিট প্রদান" : "নিট বিক্রয়"}</div><div className="value">{tk(t.out_value - t.ret_value)}</div><div className="foot">{num(t.out_copies - t.ret_copies)} কপি</div></div>
      </div>

      {isProducer && (
        <section className="card" style={{ marginBottom: 18 }}>
          <div className="card-head">
            <div><h2>এই উৎপাদকের বইয়ের হিসাব (কনসাইনমেন্ট)</h2><p>অন্যের কাছে বিক্রি বা উপহার হলে গুদামজাত মূল্য উৎপাদকের পাওনা হয়; উৎপাদক নিজে নিলে শুধু স্টক কমে</p></div>
            <div className="actions">
              <Link className="btn btn-sm" href={`/documents/new?type=dispatch&party=${id}`}><Icon name="send" size={14} />উৎপাদককে প্রদান</Link>
              <a className="btn btn-sm" href={`/api/export?r=stock&producer=${id}`}><Icon name="download" size={14} />স্টক CSV</a>
            </div>
          </div>
          {own.length === 0 ? (
            <Empty icon="book" title="এই উৎপাদকের কোনো বই নেই" action={<Link className="btn btn-primary" href="/books/new">বই যোগ করুন</Link>}>
              বই যোগ বা এডিট করার সময় “উৎপাদক / মালিক প্রকাশক” ঘরে এই নামটি বেছে নিন।
            </Empty>
          ) : (
            <div className="table-wrap">
              <table className="responsive">
                <thead>
                  <tr>
                    <th>বই</th><th className="num">গৃহীত</th><th className="num">গুদামে মজুদ</th>
                    <th className="num">অন্যদের কাছে নিট বিক্রি</th><th className="num">উপহার</th>
                    <th className="num">উৎপাদক নিজে নিলেন</th><th className="num">উৎপাদকের পাওনা</th>
                  </tr>
                </thead>
                <tbody>
                  {own.map((b) => (
                    <tr key={b.id}>
                      <td className="full"><Link className="row-link" href={`/books/${b.id}`}><div className="title">{b.title}</div><div className="meta">গুদামজাত মূল্য {price(b.cost)}</div></Link></td>
                      <td className="num hide-sm">{num(b.received)}</td>
                      <td className="num"><b>{num(b.stock)}</b></td>
                      <td className="num">{num(b.other_copies)}</td>
                      <td className="num hide-sm">{num(b.gift_copies)}</td>
                      <td className="num hide-sm">{num(b.own_copies)}</td>
                      <td className="num"><b>{tk(b.consign)}</b></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>মোট</td><td className="num hide-sm">{num(own.reduce((a, b) => a + b.received, 0))}</td>
                    <td className="num">{num(ownTotals.stock)}</td><td className="num">{num(ownTotals.other)}</td>
                    <td className="num hide-sm">{num(ownTotals.gift)}</td><td className="num hide-sm">{num(ownTotals.self)}</td>
                    <td className="num">{tk(ownTotals.consign)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="card" style={{ marginBottom: 18 }} id="ledger">
        <div className="card-head">
          <div><h2>লেজার (হিসাব বিবরণী)</h2><p>সর্বশেষ ১০০টি লেনদেন; ব্যালান্স ধনাত্মক = পার্টির কাছে পাওনা, ঋণাত্মক = দেনা</p></div>
          <a className="btn btn-sm" href={`/api/export?r=ledger&party=${id}`}><Icon name="download" size={14} />CSV</a>
        </div>
        {ledger.length === 0 ? <Empty icon="wallet" title="এখনো কোনো টাকার হিসাব নেই" /> : (
          <div className="table-wrap">
            <table className="responsive">
              <thead><tr><th>তারিখ</th><th>বিবরণ</th><th>রেফ</th><th className="num">পাওনা বাড়ল</th><th className="num">পাওনা কমল</th><th className="num">ব্যালান্স</th></tr></thead>
              <tbody>
                {ledger.map((e, i) => (
                  <tr key={i}>
                    <td className="nowrap">{date(e.entry_date)}</td>
                    <td>{LEDGER_LABEL(e.source, e.kind)}</td>
                    <td className="mono">
                      <Link className="link" href={e.source === "payment" ? `/payments/${e.source_id}` : `/documents/${e.source_id}`}>{e.ref_no}</Link>
                    </td>
                    <td className="num">{e.amount > 0 ? tk(e.amount) : ""}</td>
                    <td className="num">{e.amount < 0 ? tk(-e.amount) : ""}</td>
                    <td className="num"><b>{e.running < 0 ? "−" : ""}{tk(Math.abs(e.running))}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid-main">
        <section className="card">
          <div className="card-head"><h2>সাম্প্রতিক চালান</h2><Link className="btn btn-sm btn-ghost" href={`/documents?party=${id}`}>সব দেখুন <Icon name="arrow" size={14} /></Link></div>
          {docs.rows.length === 0 ? <Empty icon="file" title="এখনো কোনো চালান নেই" /> : (
            <div className="table-wrap">
              <table className="responsive">
                <thead><tr><th>চালান নং</th><th>তারিখ</th><th>ধরন</th><th className="num">কপি</th><th className="num">নিট মূল্য</th></tr></thead>
                <tbody>
                  {docs.rows.map((d) => (
                    <tr key={d.id} className={d.status === "void" ? "is-void" : ""}>
                      <td><Link className="link mono" href={`/documents/${d.id}`}><span className="strike">{d.doc_no}</span></Link></td>
                      <td className="nowrap">{date(d.doc_date)}</td>
                      <td><TypeBadge type={d.type} /></td>
                      <td className="num">{num(d.copies)}</td>
                      <td className="num">{tk(d.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <aside className="stack">
          <section className="card">
            <div className="card-head"><h2>যোগাযোগ</h2></div>
            <div className="card-body">
              <dl className="dl">
                <dt>ফোন</dt><dd className="mono">{p.phone ?? "—"}</dd>
                <dt>ইমেইল</dt><dd>{p.email ?? "—"}</dd>
                <dt>ঠিকানা</dt><dd style={{ whiteSpace: "pre-line" }}>{p.address ?? "—"}</dd>
                <dt>ডিফল্ট ছাড়</dt><dd>{p.default_discount}%</dd>
                {p.note && <><dt>নোট</dt><dd>{p.note}</dd></>}
              </dl>
            </div>
            <div className="card-foot stack" style={{ gap: 8 }}>
              <form action={setPartyActive.bind(null, id, !p.active)}>
                <button className="btn btn-ghost btn-block" type="submit">{p.active ? "নিষ্ক্রিয় করুন" : "আবার সক্রিয় করুন"}</button>
              </form>
              {user.role === "admin" && (
                <form action={deleteParty.bind(null, id)}>
                  <ConfirmButton className="btn btn-danger btn-block" message={`"${p.name}" মুছবেন?`}><Icon name="trash" size={16} />মুছে ফেলুন</ConfirmButton>
                </form>
              )}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

function LEDGER_LABEL(source: string, kind: string) {
  if (source === "payment") return kind === "in" ? "আদায় (পার্টি দিল)" : "পরিশোধ (আমরা দিলাম)";
  if (source === "consignment") {
    return kind === "return" ? "কনসাইনমেন্ট: বিক্রেতার ফেরত" : kind === "gift" ? "কনসাইনমেন্ট: উপহার দেওয়া কপি" : "কনসাইনমেন্ট: অন্যের কাছে বিক্রি";
  }
  return kind === "dispatch" ? "বিক্রয় চালান" : kind === "return" ? "ফেরত গ্রহণ" : kind === "receive" ? "মুদ্রণ গ্রহণ (ক্রয়)" : kind;
}

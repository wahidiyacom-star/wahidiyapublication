import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader, TypeBadge } from "@/components/ui";
import { deleteParty, setPartyActive } from "@/lib/actions/masters";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { date, num, tk } from "@/lib/format";
import { listDocuments } from "@/lib/queries";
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

  const [sum, docs] = await Promise.all([
    one<{ out_copies: number; out_value: number; ret_copies: number; ret_value: number; in_copies: number; in_value: number }>(
      `select coalesce(sum(l.qty) filter (where d.type='dispatch'),0)::int as out_copies,
              coalesce(sum(l.qty*l.unit_price*(1-l.discount_pct/100)) filter (where d.type='dispatch'),0)::float8 as out_value,
              coalesce(sum(l.qty) filter (where d.type='return'),0)::int as ret_copies,
              coalesce(sum(l.qty*l.unit_price*(1-l.discount_pct/100)) filter (where d.type='return'),0)::float8 as ret_value,
              coalesce(sum(l.qty) filter (where d.type='receive'),0)::int as in_copies,
              coalesce(sum(l.qty*l.unit_price*(1-l.discount_pct/100)) filter (where d.type='receive'),0)::float8 as in_value
         from documents d join document_lines l on l.document_id = d.id
        where d.party_id = $1 and d.status = 'posted'`, [id]),
    listDocuments({ party: String(id), limit: 20, offset: 0 }),
  ]);
  const t = sum!;
  const isPress = p.kind === "press";

  return (
    <>
      <PageHeader
        crumbs={[{ href: "/parties", label: "পার্টি" }]}
        title={<>{p.name} {!p.active && <span className="badge plain tone-neutral" style={{ verticalAlign: "middle" }}>নিষ্ক্রিয়</span>}</>}
        sub={PARTY_KINDS[p.kind]}
        actions={<>
          <Link className="btn" href={`/parties/${id}?edit=1`}><Icon name="edit" size={16} />এডিট</Link>
          <Link className="btn btn-primary" href={`/documents/new?type=${isPress ? "receive" : "dispatch"}`}><Icon name="plus" size={16} />{isPress ? "মুদ্রণ গ্রহণ" : "বিক্রয় চালান"}</Link>
        </>}
      />
      {sp(s.err) === "used" && <div className="alert alert-warn"><Icon name="alert" size={17} />এই পার্টির চালান আছে, তাই মোছা যাবে না। নিষ্ক্রিয় করে রাখুন।</div>}

      <div className="stats">
        {isPress || t.in_copies > 0 ? (
          <div className="card stat"><div className="label">মুদ্রণ গ্রহণ</div><div className="value">{num(t.in_copies)}</div><div className="foot">মোট বিল {tk(t.in_value)}</div></div>
        ) : null}
        <div className="card stat"><div className="label">বিক্রয় প্রেরণ</div><div className="value">{num(t.out_copies)}</div><div className="foot">{tk(t.out_value)}</div></div>
        <div className="card stat"><div className="label">ফেরত</div><div className="value">{num(t.ret_copies)}</div><div className="foot">{tk(t.ret_value)}{t.out_copies ? ` · ${Math.round((t.ret_copies / t.out_copies) * 100)}% ফেরত হার` : ""}</div></div>
        <div className="card stat"><div className="label">নিট বিক্রয়</div><div className="value">{tk(t.out_value - t.ret_value)}</div><div className="foot">{num(t.out_copies - t.ret_copies)} কপি</div></div>
      </div>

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

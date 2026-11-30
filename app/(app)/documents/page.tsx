import Link from "next/link";
import { AutoSubmitSelect } from "@/components/ClientBits";
import { Icon } from "@/components/Icon";
import { Empty, PageHeader, PayBadge, Pager, TypeBadge } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { date, num, tk } from "@/lib/format";
import { listDocuments, locationOptions, partyOptions } from "@/lib/queries";
import { DOC_TYPES, DOC_TYPE_KEYS, PAGE_SIZE, isDocType, sp, type SearchParams } from "@/lib/constants";

export const metadata = { title: "চালান ও লেনদেন" };

export default async function Documents({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const f = {
    type: isDocType(sp(s.type)) ? sp(s.type) : "", q: sp(s.q), party: sp(s.party), location: sp(s.location),
    from: sp(s.from), to: sp(s.to), status: ["posted", "void"].includes(sp(s.status)) ? sp(s.status) : "",
  };
  const page = Math.max(1, Number(sp(s.page)) || 1);
  const deleted = sp(s.deleted);
  const [{ rows, total }, parties, locations] = await Promise.all([
    listDocuments({ ...f, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    partyOptions(), locationOptions(),
  ]);
  const tabHref = (t: string) => {
    const q = new URLSearchParams({ ...f, type: t });
    for (const [k, v] of [...q.entries()]) if (!v) q.delete(k);
    const str = q.toString();
    return `/documents${str ? `?${str}` : ""}`;
  };
  const filtered = Boolean(f.q || f.party || f.location || f.from || f.to || f.status);

  return (
    <>
      <PageHeader
        title="চালান ও লেনদেন"
        sub="প্রতিটি স্টক নড়াচড়ার লিখিত রেকর্ড। বাতিল চালানও এখানে থাকে, স্টকে গোনা হয় না।"
        actions={<Link className="btn btn-primary" href="/documents/new?type=dispatch"><Icon name="plus" size={16} />নতুন চালান</Link>}
      />
      {deleted && <div className="alert alert-ok"><Icon name="check" size={17} /><span><b className="mono">{deleted}</b> মুছে ফেলা হয়েছে এবং স্টক নতুন করে হিসাব হয়েছে। আগের অবস্থা অডিট লগে আছে।</span></div>}
      <div style={{ marginBottom: 14, overflowX: "auto" }}>
        <nav className="tabs" aria-label="ধরন">
          <Link href={tabHref("")} aria-current={!f.type ? "page" : undefined}>সব</Link>
          {DOC_TYPE_KEYS.map((k) => (
            <Link key={k} href={tabHref(k)} aria-current={f.type === k ? "page" : undefined}>{DOC_TYPES[k].label}</Link>
          ))}
        </nav>
      </div>
      <section className="card">
        <form className="toolbar" role="search">
          {f.type && <input type="hidden" name="type" value={f.type} />}
          <div className="grow input-icon">
            <Icon name="search" size={16} />
            <input className="input" name="q" defaultValue={f.q} placeholder="চালান নং, রেফারেন্স বা পার্টি" aria-label="খুঁজুন" />
          </div>
          <AutoSubmitSelect className="select" name="party" defaultValue={f.party} aria-label="পার্টি">
            <option value="">সব পার্টি</option>
            {parties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </AutoSubmitSelect>
          <AutoSubmitSelect className="select" name="location" defaultValue={f.location} aria-label="লোকেশন">
            <option value="">সব লোকেশন</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </AutoSubmitSelect>
          <input className="input" type="date" name="from" defaultValue={f.from} aria-label="শুরুর তারিখ" title="শুরুর তারিখ" />
          <input className="input" type="date" name="to" defaultValue={f.to} aria-label="শেষ তারিখ" title="শেষ তারিখ" />
          <AutoSubmitSelect className="select" name="status" defaultValue={f.status} aria-label="অবস্থা">
            <option value="">সব অবস্থা</option>
            <option value="posted">পোস্টেড</option>
            <option value="void">বাতিল</option>
          </AutoSubmitSelect>
          <button className="btn" type="submit">ফিল্টার</button>
          {filtered && <Link className="btn btn-ghost" href={f.type ? `/documents?type=${f.type}` : "/documents"}>মুছুন</Link>}
        </form>
        {rows.length === 0 ? (
          <Empty icon="file" title={filtered || f.type ? "এই ফিল্টারে কোনো চালান নেই" : "এখনো কোনো চালান নেই"}
            action={<Link className="btn btn-primary" href={`/documents/new?type=${f.type || "receive"}`}>নতুন চালান লিখুন</Link>} />
        ) : (
          <div className="table-wrap">
            <table className="responsive">
              <thead>
                <tr><th>চালান নং</th><th>তারিখ</th><th>ধরন</th><th>পার্টি / লোকেশন</th><th>রেফারেন্স</th><th className="num">কপি</th><th className="num">মোট</th><th>পরিশোধ</th></tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id} className={d.status === "void" ? "is-void" : ""}>
                    <td>
                      <Link className="link mono" href={`/documents/${d.id}`}><span className="strike">{d.doc_no}</span></Link>
                      {d.status === "void" && <span className="badge tone-danger" style={{ marginLeft: 6 }}>বাতিল</span>}
                    </td>
                    <td className="nowrap">{date(d.doc_date)}</td>
                    <td><TypeBadge type={d.type} /></td>
                    <td className="full">
                      {d.party && <div className="title">{d.party}</div>}
                      <div className="meta">{d.from_name}{d.from_name && d.to_name ? " → " : ""}{d.to_name}</div>
                    </td>
                    <td className="mono hide-sm">{d.reference ?? "—"}</td>
                    <td className="num">{num(d.copies)}</td>
                    <td className="num">{d.amount ? tk(d.amount) : "—"}</td>
                    <td className="hide-sm"><PayBadge d={d} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager base="/documents" params={f} page={page} total={total} size={PAGE_SIZE} />
      </section>
    </>
  );
}

import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Icon } from "@/components/Icon";
import { Empty, Field, PageHeader } from "@/components/ui";
import { saveLocation, setLocationActive } from "@/lib/actions/masters";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { num, tk } from "@/lib/format";
import { LOCATION_KINDS, sp, type SearchParams } from "@/lib/constants";

export const metadata = { title: "লোকেশন" };

type Loc = { id: number; name: string; kind: string; address: string | null; active: boolean; copies: number; titles: number; value: number };

export default async function Locations({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  const s = await searchParams;
  const editId = Number(sp(s.edit)) || null;
  const rows = await query<Loc>(
    `select lo.id, lo.name, lo.kind, lo.address, lo.active,
            coalesce(sum(st.qty), 0)::int as copies,
            (count(*) filter (where st.qty > 0))::int as titles,
            coalesce(sum(st.qty * b.cost) filter (where st.qty > 0), 0)::float8 as value
       from locations lo
       left join stock_balance st on st.location_id = lo.id
       left join books b on b.id = st.book_id
      group by lo.id order by lo.active desc, lo.name`);
  const editing = rows.find((r) => r.id === editId);

  return (
    <>
      <PageHeader title="লোকেশন" sub="গুদাম, শোরুম/বিক্রয়কেন্দ্র, বইমেলা স্টল — যেখানে কপি রাখা থাকে" />
      {sp(s.err) === "stock" && <div className="alert alert-warn"><Icon name="alert" size={17} />এই লোকেশনে এখনো স্টক আছে। আগে অন্য লোকেশনে ট্রান্সফার করুন, তারপর নিষ্ক্রিয় করুন।</div>}
      <div className="grid-main">
        <section className="card">
          {rows.length === 0 ? <Empty icon="pin" title="এখনো কোনো লোকেশন নেই">ডান পাশের ফর্ম থেকে প্রথম গুদাম যোগ করুন।</Empty> : (
            <div className="table-wrap">
              <table className="responsive">
                <thead><tr><th>লোকেশন</th><th>ধরন</th><th className="num">টাইটেল</th><th className="num">কপি</th><th className="num">মূল্য (খরচে)</th><th /></tr></thead>
                <tbody>
                  {rows.map((l) => (
                    <tr key={l.id} className={l.active ? "" : "is-void"}>
                      <td className="full"><div className="title">{l.name}{!l.active && <span className="badge plain tone-neutral" style={{ marginLeft: 8 }}>নিষ্ক্রিয়</span>}</div>{l.address && <div className="meta">{l.address}</div>}</td>
                      <td><span className="badge plain tone-neutral">{LOCATION_KINDS[l.kind]}</span></td>
                      <td className="num hide-sm">{num(l.titles)}</td>
                      <td className="num"><b>{num(l.copies)}</b></td>
                      <td className="num hide-sm">{tk(l.value)}</td>
                      <td className="num">
                        <div className="actions" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
                          <Link className="btn btn-sm btn-ghost" href={`/locations?edit=${l.id}`}>এডিট</Link>
                          <form action={setLocationActive.bind(null, l.id, !l.active)}>
                            <button className="btn btn-sm btn-ghost" type="submit">{l.active ? "নিষ্ক্রিয়" : "সক্রিয়"}</button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card" key={editing?.id ?? "new"}>
          <div className="card-head"><h2>{editing ? "লোকেশন এডিট" : "নতুন লোকেশন"}</h2></div>
          <div className="card-body">
            <ActionForm action={saveLocation.bind(null, editing?.id ?? null)} resetOnOk={!editing}>
              <div className="stack" style={{ gap: 14 }}>
                <Field label="নাম" name="name" required col="">
                  <input className="input" id="name" name="name" defaultValue={editing?.name ?? ""} required placeholder="যেমন: বাংলাবাজার মূল গুদাম" />
                </Field>
                <Field label="ধরন" name="kind" required col="">
                  <select className="select" id="kind" name="kind" defaultValue={editing?.kind ?? "warehouse"}>
                    {Object.entries(LOCATION_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </Field>
                <Field label="ঠিকানা" name="address" col="">
                  <input className="input" id="address" name="address" defaultValue={editing?.address ?? ""} />
                </Field>
                <div className="form-actions">
                  {editing && <Link className="btn btn-ghost" href="/locations">বাতিল</Link>}
                  <button className="btn btn-primary" type="submit">{editing ? "সেভ করুন" : "যোগ করুন"}</button>
                </div>
              </div>
            </ActionForm>
          </div>
        </section>
      </div>
    </>
  );
}

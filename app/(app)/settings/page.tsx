import { ActionForm } from "@/components/ActionForm";
import { Icon } from "@/components/Icon";
import { Field, PageHeader } from "@/components/ui";
import { sp, type SearchParams } from "@/lib/constants";
import { addUser, changePassword, setUserActive } from "@/lib/actions/users";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import Link from "next/link";
import { date, dateTime } from "@/lib/format";
import { getOrg } from "@/lib/org";
import { OrgForm } from "./OrgForm";

export const metadata = { title: "সেটিংস" };

export default async function Settings({ searchParams }: { searchParams: SearchParams }) {
  const me = await requireUser();
  const s = await searchParams;
  const deletedName = sp(s.user_deleted);
  const org = await getOrg();
  const audit = me.role === "admin"
    ? await query<{ id: number; at: string; action: string; document_id: number; doc_no: string | null; reason: string | null; user_name: string | null; exists: boolean }>(
        `select a.id, a.at, a.action, a.document_id, a.doc_no, a.reason, u.name as user_name,
                exists (select 1 from documents d where d.id = a.document_id) as exists
           from audit_log a left join users u on u.id = a.user_id
          order by a.at desc limit 30`).catch(() => [])
    : [];
  const users = me.role === "admin"
    ? await query<{ id: number; name: string; email: string; role: string; active: boolean; created_at: string }>(
        `select id, name, email, role, active, created_at from users where deleted_at is null order by active desc, name`)
    : [];

  return (
    <>
      <PageHeader title="সেটিংস ও ব্যবহারকারী" sub={`${me.name} · ${me.email}`} />
      <section className="card" style={{ marginBottom: 18 }} id="organization">
        <div className="card-head">
          <div>
            <h2>প্রতিষ্ঠানের প্রোফাইল</h2>
            <p>{me.role === "admin" ? "সাইডবার, লগইন পাতা ও প্রিন্ট করা চালানের মাথায় এই তথ্য দেখাবে" : "শুধু অ্যাডমিন এই তথ্য বদলাতে পারেন"}</p>
          </div>
        </div>
        <div className="card-body">
          <OrgForm org={org} readOnly={me.role !== "admin"} />
        </div>
      </section>
      <div className="grid-main">
        <div className="stack">
          {me.role === "admin" && deletedName && (
            <div className="alert alert-ok"><Icon name="check" size={17} /><span>
              <b>{deletedName}</b>-কে মুছে ফেলা হয়েছে।{sp(s.kept) ? " তাঁর লেখা পুরনো চালান ও রেকর্ডে নাম থেকে যাবে; লগইন চিরতরে বন্ধ।" : ""}
            </span></div>
          )}
          {me.role === "admin" && (
            <section className="card">
              <div className="card-head"><div><h2>ব্যবহারকারী</h2><p>স্টাফ চালান লিখতে পারেন; শুধু অ্যাডমিন চালান বাতিল ও রেকর্ড মুছতে পারেন</p></div></div>
              <div className="table-wrap">
                <table className="responsive">
                  <thead><tr><th>নাম</th><th>ভূমিকা</th><th>যোগদান</th><th /></tr></thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id} className={u.active ? "" : "is-void"}>
                        <td className="full"><div className="title">{u.name}{u.id === me.id && <span className="muted small"> (আপনি)</span>}</div><div className="meta">{u.email}</div></td>
                        <td><span className={`badge plain ${u.role === "admin" ? "tone-move" : "tone-neutral"}`}>{u.role === "admin" ? "অ্যাডমিন" : "স্টাফ"}</span>{!u.active && <span className="badge plain tone-danger" style={{ marginLeft: 6 }}>বন্ধ</span>}</td>
                        <td className="nowrap hide-sm">{date(u.created_at)}</td>
                        <td className="num">
                          <div style={{ display: "inline-flex", gap: 6, justifyContent: "flex-end" }}>
                            <Link className="btn btn-sm" href={`/settings/users/${u.id}`}><Icon name="edit" size={14} />এডিট</Link>
                            {u.id !== me.id && (
                              <form action={setUserActive.bind(null, u.id, !u.active)}>
                                <button className="btn btn-sm btn-ghost" type="submit">{u.active ? "অ্যাক্সেস বন্ধ" : "আবার চালু"}</button>
                              </form>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card-body" style={{ borderTop: "1px solid var(--border)" }}>
                <h3 style={{ marginBottom: 12 }}>নতুন ব্যবহারকারী</h3>
                <ActionForm action={addUser} resetOnOk>
                  <div className="form-grid">
                    <Field label="নাম" name="u_name" required><input className="input" id="u_name" name="name" required /></Field>
                    <Field label="ইমেইল" name="u_email" required><input className="input" id="u_email" name="email" type="email" required autoComplete="off" /></Field>
                    <Field label="প্রাথমিক পাসওয়ার্ড" name="u_password" required hint="অন্তত ৮ অক্ষর; পরে নিজে বদলে নিতে পারবেন">
                      <input className="input" id="u_password" name="password" type="text" minLength={8} required autoComplete="off" />
                    </Field>
                    <Field label="ভূমিকা" name="u_role">
                      <select className="select" id="u_role" name="role" defaultValue="staff"><option value="staff">স্টাফ</option><option value="admin">অ্যাডমিন</option></select>
                    </Field>
                    <div className="col-12 form-actions"><button className="btn btn-primary" type="submit">অ্যাকাউন্ট তৈরি করুন</button></div>
                  </div>
                </ActionForm>
              </div>
            </section>
          )}
        </div>
        <section className="card">
          <div className="card-head"><h2>পাসওয়ার্ড বদলান</h2></div>
          <div className="card-body">
            <ActionForm action={changePassword} resetOnOk>
              <div className="stack" style={{ gap: 14 }}>
                <Field label="বর্তমান পাসওয়ার্ড" name="current" col=""><input className="input" id="current" name="current" type="password" autoComplete="current-password" required /></Field>
                <Field label="নতুন পাসওয়ার্ড" name="next" col=""><input className="input" id="next" name="next" type="password" minLength={8} autoComplete="new-password" required /></Field>
                <Field label="আবার লিখুন" name="confirm" col=""><input className="input" id="confirm" name="confirm" type="password" autoComplete="new-password" required /></Field>
                <button className="btn btn-primary" type="submit">পাসওয়ার্ড বদলান</button>
              </div>
            </ActionForm>
          </div>
        </section>
      </div>
      {me.role === "admin" && (
        <section className="card" style={{ marginTop: 18 }} id="audit">
          <div className="card-head"><div><h2>অডিট লগ</h2><p>চালান এডিট, বাতিল ও মোছার সর্বশেষ ৩০টি রেকর্ড; প্রতিটির আগের অবস্থা ডেটাবেসে সংরক্ষিত</p></div></div>
          {audit.length === 0 ? <p className="card-body muted">এখনো কোনো এডিট, বাতিল বা মোছা হয়নি।</p> : (
            <div className="table-wrap">
              <table className="responsive">
                <thead><tr><th>সময়</th><th>কাজ</th><th>চালান</th><th>ব্যবহারকারী</th><th>কারণ</th></tr></thead>
                <tbody>
                  {audit.map((a) => (
                    <tr key={a.id}>
                      <td className="nowrap">{dateTime(a.at)}</td>
                      <td><span className={`badge plain ${a.action === "delete" ? "tone-danger" : a.action === "void" ? "tone-warn" : "tone-out"}`}>{a.action === "delete" ? "মুছে ফেলা" : a.action === "void" ? "বাতিল" : "এডিট"}</span></td>
                      <td className="mono">{a.exists ? <Link className="link" href={`/documents/${a.document_id}`}>{a.doc_no}</Link> : a.doc_no}</td>
                      <td>{a.user_name ?? "—"}</td>
                      <td className="full">{a.reason ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}

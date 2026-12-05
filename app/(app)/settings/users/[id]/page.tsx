import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { deleteUser, updateUser } from "@/lib/actions/users";
import { requireAdmin } from "@/lib/auth";
import { one } from "@/lib/db";
import { date, dateTime } from "@/lib/format";
import { DeleteUserForm, UserEditForm } from "./UserForms";

export const metadata = { title: "ব্যবহারকারী এডিট" };

export default async function EditUser({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const u = await one<{ id: number; name: string; email: string; role: "admin" | "staff"; active: boolean; created_at: string;
    docs: number; pays: number; exps: number; last_seen: string | null }>(
    `select u.id, u.name, u.email, u.role, u.active, u.created_at,
            (select count(*)::int from documents where created_by = u.id) as docs,
            (select count(*)::int from payments where created_by = u.id) as pays,
            (select count(*)::int from expenses where created_by = u.id) as exps,
            (select max(expires_at) from sessions where user_id = u.id) as last_seen
       from users u where u.id = $1 and u.deleted_at is null`, [id]);
  if (!u) notFound();
  const self = u.id === me.id;
  const records = u.docs + u.pays + u.exps;

  return (
    <>
      <PageHeader title={`${u.name}${self ? " (আপনি)" : ""}`}
        sub={`যোগদান ${date(u.created_at)} · ${u.docs}টি চালান · ${u.pays}টি আদায়/পরিশোধ · ${u.exps}টি খরচ লিখেছেন`}
        crumbs={[{ href: "/settings", label: "সেটিংস" }]} />
      <section className="card" style={{ maxWidth: 760 }}>
        <div className="card-head"><div><h2>তথ্য ও ভূমিকা</h2><p>অ্যাডমিন সব পারেন; স্টাফ চালান, আদায় ও খরচ লিখতে পারেন, কিন্তু এডিট/বাতিল/মুছতে পারেন না</p></div></div>
        <UserEditForm action={updateUser.bind(null, u.id)} user={u} self={self} />
      </section>

      {!self && (
        <section className="card" style={{ maxWidth: 760, marginTop: 16, borderColor: "var(--danger-border, var(--border))" }}>
          <div className="card-head"><div><h2 style={{ color: "var(--danger)" }}>ব্যবহারকারী মুছুন</h2>
            <p>{records > 0
              ? "এই ব্যবহারকারীর লেখা রেকর্ড আছে। মুছলে তালিকা থেকে সরে যাবেন ও লগইন চিরতরে বন্ধ হবে, ইমেইল আবার ব্যবহার করা যাবে; তবে পুরনো চালান ও রেকর্ডে তাঁর নাম থেকে যাবে।"
              : "এই ব্যবহারকারীর লেখা কোনো রেকর্ড নেই — সম্পূর্ণ মুছে যাবে।"}
              {" "}শুধু সাময়িকভাবে আটকাতে চাইলে মোছার বদলে ওপরে “অ্যাক্সেস চালু” টিক তুলে দিন।</p></div></div>
          <div className="card-body">
            <DeleteUserForm action={deleteUser.bind(null, u.id)} name={u.name} />
          </div>
        </section>
      )}
      {u.last_seen && <p className="small muted" style={{ marginTop: 12 }}>সর্বশেষ সেশনের মেয়াদ: {dateTime(u.last_seen)}</p>}
    </>
  );
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hashPassword, requireAdmin, requireUser, verifyPassword } from "@/lib/auth";
import { one, query, userMessage } from "@/lib/db";
import type { FormState } from "@/lib/constants";

export async function changePassword(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const current = String(f.get("current") ?? ""), next = String(f.get("next") ?? ""), confirm = String(f.get("confirm") ?? "");
  if (next.length < 8) return { error: "নতুন পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।" };
  if (next !== confirm) return { error: "নতুন পাসওয়ার্ড দুটি মেলেনি।" };
  const row = await one<{ password_hash: string }>(`select password_hash from users where id = $1`, [user.id]);
  if (!row || !(await verifyPassword(current, row.password_hash))) return { error: "বর্তমান পাসওয়ার্ড সঠিক নয়।" };
  await query(`update users set password_hash = $1 where id = $2`, [await hashPassword(next), user.id]);
  return { ok: "পাসওয়ার্ড বদলানো হয়েছে।" };
}

export async function addUser(_: FormState, f: FormData): Promise<FormState> {
  await requireAdmin();
  const name = String(f.get("name") ?? "").trim();
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  const password = String(f.get("password") ?? "");
  const role = f.get("role") === "admin" ? "admin" : "staff";
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return { error: "নাম ও সঠিক ইমেইল দিন।" };
  if (password.length < 8) return { error: "পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।" };
  try {
    await query(`insert into users (name, email, password_hash, role) values ($1, $2, $3, $4)`, [name, email, await hashPassword(password), role]);
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath("/settings");
  return { ok: `${name}-এর অ্যাকাউন্ট তৈরি হয়েছে। ইমেইল ও পাসওয়ার্ড তাঁকে জানিয়ে দিন।` };
}

export async function setUserActive(id: number, active: boolean) {
  const me = await requireAdmin();
  if (id === me.id) return;
  // শেষ সক্রিয় অ্যাডমিনকে বন্ধ করা যাবে না
  if (!active) {
    const u = await one<{ role: string }>(`select role from users where id = $1`, [id]);
    if (u?.role === "admin" && (await activeAdminsExcept(id)) === 0) return;
  }
  await query(`update users set active = $1 where id = $2`, [active, id]);
  if (!active) await query(`delete from sessions where user_id = $1`, [id]);
  revalidatePath("/settings");
}

/* ---------- ব্যবহারকারী এডিট ও মোছা (অ্যাডমিন) ---------- */

/** সক্রিয় অ্যাডমিন কতজন থাকবেন (নিজেকে বা শেষ অ্যাডমিনকে সরিয়ে সিস্টেম তালাবদ্ধ হওয়া আটকাতে) */
async function activeAdminsExcept(id: number) {
  return (await one<{ n: number }>(
    `select count(*)::int as n from users where role = 'admin' and active and deleted_at is null and id <> $1`, [id]))?.n ?? 0;
}

/** নাম, ইমেইল, ভূমিকা, অবস্থা ও (ঐচ্ছিক) নতুন পাসওয়ার্ড */
export async function updateUser(id: number, _: FormState, f: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const cur = await one<{ role: string; active: boolean; email: string }>(
    `select role, active, email from users where id = $1 and deleted_at is null`, [id]);
  if (!cur) return { error: "ব্যবহারকারী পাওয়া যায়নি।" };

  const name = String(f.get("name") ?? "").trim();
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  const role = f.get("role") === "admin" ? "admin" : "staff";
  const active = f.get("active") === "on" || f.get("active") === "1";
  const password = String(f.get("password") ?? "");

  if (!name) return { error: "নাম লিখুন।" };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "সঠিক ইমেইল দিন।" };
  if (password && password.length < 8) return { error: "নতুন পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।" };
  if (id === me.id && role !== "admin") return { error: "নিজের অ্যাডমিন ভূমিকা নিজে সরানো যায় না — অন্য অ্যাডমিনকে দিয়ে করান।" };
  if (id === me.id && !active) return { error: "নিজের অ্যাক্সেস নিজে বন্ধ করা যায় না।" };
  if (cur.role === "admin" && (role !== "admin" || !active) && (await activeAdminsExcept(id)) === 0) {
    return { error: "অন্তত একজন সক্রিয় অ্যাডমিন থাকতে হবে। আগে অন্য কাউকে অ্যাডমিন করুন।" };
  }

  try {
    if (password) {
      await query(`update users set name = $2, email = $3, role = $4, active = $5, password_hash = $6 where id = $1`,
        [id, name, email, role, active, await hashPassword(password)]);
    } else {
      await query(`update users set name = $2, email = $3, role = $4, active = $5 where id = $1`, [id, name, email, role, active]);
    }
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (err?.code === "23505" || String(err?.message ?? "").includes("users_email_key")) return { error: "এই ইমেইলে আরেকটি অ্যাকাউন্ট আছে।" };
    return { error: userMessage(e) };
  }
  // পাসওয়ার্ড/ইমেইল বদলালে বা বন্ধ করলে: অন্য সব ডিভাইস থেকে লগআউট (নিজের বর্তমান সেশন বাদে নয় — নিজের পাসওয়ার্ড বদলালে আবার লগইন)
  if ((password || email !== cur.email || !active) && id !== me.id) await query(`delete from sessions where user_id = $1`, [id]);
  revalidatePath("/settings");
  return {
    ok: `${name}-এর তথ্য সেভ হয়েছে।${password ? " নতুন পাসওয়ার্ড তাঁকে জানিয়ে দিন।" : ""}${!active && id !== me.id ? " তাঁর সব ডিভাইস থেকে লগআউট করা হয়েছে।" : ""}`,
  };
}

/**
 * মোছা: কোনো রেকর্ড না থাকলে সম্পূর্ণ মুছে যায়।
 * রেকর্ড থাকলে তালিকা থেকে সরে যায়, লগইন চিরতরে বন্ধ, ইমেইল মুক্ত হয় — পুরনো চালানে নাম থাকে।
 */
export async function deleteUser(id: number, _: FormState, f: FormData): Promise<FormState> {
  const me = await requireAdmin();
  if (id === me.id) return { error: "নিজের অ্যাকাউন্ট নিজে মোছা যায় না।" };
  const u = await one<{ name: string; role: string; active: boolean }>(
    `select name, role, active from users where id = $1 and deleted_at is null`, [id]);
  if (!u) return { error: "ব্যবহারকারী পাওয়া যায়নি।" };
  if (String(f.get("confirm") ?? "").trim() !== u.name.trim()) return { error: "নিশ্চিত করতে ব্যবহারকারীর নাম হুবহু লিখুন।" };
  if (u.role === "admin" && u.active && (await activeAdminsExcept(id)) === 0) return { error: "শেষ সক্রিয় অ্যাডমিনকে মোছা যায় না।" };

  const used = (await one<{ n: number }>(`
    select (select count(*) from documents where created_by = $1 or voided_by = $1 or updated_by = $1)
         + (select count(*) from payments where created_by = $1)
         + (select count(*) from expenses where created_by = $1 or updated_by = $1)
         + (select count(*) from audit_log where user_id = $1)
         + (select count(*) from expense_audit where user_id = $1)
         + (select count(*) from org_profile where updated_by = $1) as n`, [id]))?.n ?? 0;

  await query(`delete from sessions where user_id = $1`, [id]);
  if (Number(used) === 0) {
    await query(`delete from users where id = $1`, [id]);
    revalidatePath("/settings");
    redirect(`/settings?user_deleted=${encodeURIComponent(u.name)}`);
  }
  await query(
    `update users set active = false, deleted_at = now(), password_hash = 'deleted',
            email = 'deleted+' || id || '+' || extract(epoch from now())::bigint || '@removed.invalid'
      where id = $1`, [id]);
  revalidatePath("/settings");
  redirect(`/settings?user_deleted=${encodeURIComponent(u.name)}&kept=1`);
}

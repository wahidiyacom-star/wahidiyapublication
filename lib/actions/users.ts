"use server";

import { revalidatePath } from "next/cache";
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
  await query(`update users set active = $1 where id = $2`, [active, id]);
  if (!active) await query(`delete from sessions where user_id = $1`, [id]);
  revalidatePath("/settings");
}

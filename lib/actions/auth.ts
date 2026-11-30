"use server";

import { redirect } from "next/navigation";
import { createSession, destroySession, hashPassword, verifyPassword } from "@/lib/auth";
import { one, userMessage } from "@/lib/db";
import type { FormState } from "@/lib/constants";

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "ইমেইল ও পাসওয়ার্ড দিন।" };
  try {
    const u = await one<{ id: number; password_hash: string; active: boolean }>(
      `select id, password_hash, active from users where email = $1`, [email],
    );
    if (!u || !u.active || !(await verifyPassword(password, u.password_hash))) {
      return { error: "ইমেইল বা পাসওয়ার্ড মেলেনি।" };
    }
    await createSession(u.id);
  } catch (e) {
    return { error: userMessage(e) };
  }
  redirect("/");
}

/** প্রথমবার: কোনো ব্যবহারকারী না থাকলে SETUP_KEY দিয়ে অ্যাডমিন তৈরি */
export async function setupAdmin(_: FormState, form: FormData): Promise<FormState> {
  const key = String(form.get("setup_key") ?? "");
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const expected = process.env.SETUP_KEY;
  if (!expected) return { error: "সার্ভারে SETUP_KEY সেট করা নেই। Vercel-এর Environment Variables-এ যোগ করুন।" };
  if (key !== expected) return { error: "সেটআপ কী মেলেনি।" };
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return { error: "নাম ও সঠিক ইমেইল দিন।" };
  if (password.length < 8) return { error: "পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।" };
  try {
    const count = await one<{ n: number }>(`select count(*)::int as n from users`);
    if ((count?.n ?? 0) > 0) return { error: "অ্যাডমিন আগেই তৈরি হয়েছে। লগইন করুন।" };
    const u = await one<{ id: number }>(
      `insert into users (name, email, password_hash, role) values ($1, $2, $3, 'admin') returning id`,
      [name, email, await hashPassword(password)],
    );
    await createSession(u!.id);
  } catch (e) {
    return { error: userMessage(e) };
  }
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}


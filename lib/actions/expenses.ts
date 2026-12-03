"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireUser } from "@/lib/auth";
import { one, query, userMessage } from "@/lib/db";
import type { FormState } from "@/lib/constants";

/** খরচ লেখা / এডিট (এডিট শুধু অ্যাডমিন) — টেবিল ও ফাংশন: db/migrations/012_expenses.sql */
export async function saveExpense(id: number | null, _: FormState, f: FormData): Promise<FormState> {
  const user = id ? await requireAdmin() : await requireUser();
  const payload = {
    exp_date: String(f.get("exp_date") ?? ""),
    category_id: String(f.get("category_id") ?? ""),
    amount: String(f.get("amount") ?? "0"),
    method: String(f.get("method") ?? "cash"),
    paid_to: String(f.get("paid_to") ?? ""),
    reference: String(f.get("reference") ?? ""),
    note: String(f.get("note") ?? ""),
  };
  let no = "";
  try {
    const r = await one<{ id: number }>(`select save_expense($1::jsonb, $2, $3) as id`, [JSON.stringify(payload), user.id, id]);
    no = (await one<{ exp_no: string }>(`select exp_no from expenses where id = $1`, [r!.id]))?.exp_no ?? "";
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath("/expenses");
  // "সেভ করে আরেকটি" চাপলে ফর্মেই ফিরে আসে
  if (!id && f.get("_again")) redirect(`/expenses/new?saved=${encodeURIComponent(no)}&cat=${payload.category_id}&date=${payload.exp_date}`);
  redirect(`/expenses?saved=${encodeURIComponent(no)}`);
}

export async function deleteExpense(id: number, _: FormState, f: FormData): Promise<FormState> {
  const user = await requireAdmin();
  let no = "";
  try {
    no = (await one<{ no: string }>(`select delete_expense($1, $2, $3) as no`, [id, user.id, String(f.get("reason") ?? "")]))?.no ?? "";
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath("/expenses");
  redirect(`/expenses?deleted=${encodeURIComponent(no)}`);
}

/* ---------- খাত (অ্যাডমিন) ---------- */

function dupMsg(e: unknown) {
  const err = e as { code?: string; message?: string };
  return err?.code === "23505" || String(err?.message ?? "").includes("expense_categories_name_uq")
    ? "এই নামে খাত আগে থেকেই আছে।" : userMessage(e);
}

export async function addExpenseCategory(_: FormState, f: FormData): Promise<FormState> {
  await requireAdmin();
  const name = String(f.get("name") ?? "").trim();
  if (!name) return { error: "খাতের নাম লিখুন।" };
  if (name.length > 60) return { error: "খাতের নাম ৬০ অক্ষরের মধ্যে রাখুন।" };
  try {
    await query(`insert into expense_categories (name, sort) values ($1, 500)`, [name]);
  } catch (e) {
    return { error: dupMsg(e) };
  }
  revalidatePath("/expenses", "layout");
  return { ok: `“${name}” খাত যোগ হয়েছে।` };
}

export async function renameExpenseCategory(id: number, _: FormState, f: FormData): Promise<FormState> {
  await requireAdmin();
  const name = String(f.get("name") ?? "").trim();
  if (!name || name.length > 60) return { error: "খাতের নাম সঠিক নয়।" };
  try {
    await query(`update expense_categories set name = $2 where id = $1`, [id, name]);
  } catch (e) {
    return { error: dupMsg(e) };
  }
  revalidatePath("/expenses", "layout");
  return { ok: "নাম বদলানো হয়েছে।" };
}

export async function toggleExpenseCategory(id: number, active: boolean) {
  await requireAdmin();
  await query(`update expense_categories set active = $2 where id = $1`, [id, active]);
  revalidatePath("/expenses", "layout");
}

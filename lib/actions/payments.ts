"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireUser } from "@/lib/auth";
import { one, query, userMessage } from "@/lib/db";
import type { FormState } from "@/lib/constants";

/** আদায় (direction=in) বা পরিশোধ (direction=out) লেখা; মওকুফ (waiver) সহ */
export async function createPayment(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const payload = {
    direction: String(f.get("direction") ?? ""),
    party_id: String(f.get("party_id") ?? ""),
    pay_date: String(f.get("pay_date") ?? ""),
    amount: String(f.get("amount") ?? "0"),
    waiver: String(f.get("waiver") ?? "0"),
    method: String(f.get("method") ?? "cash"),
    reference: String(f.get("reference") ?? ""),
    note: String(f.get("note") ?? ""),
    document_id: String(f.get("document_id") ?? ""),
  };
  let id: number;
  try {
    id = (await one<{ id: number }>(`select post_payment($1::jsonb, $2) as id`, [JSON.stringify(payload), user.id]))!.id;
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/payments/${id}?saved=1`);
}

export async function deletePayment(id: number, _: FormState, f: FormData): Promise<FormState> {
  const user = await requireAdmin();
  let no = "";
  try {
    no = (await one<{ no: string }>(`select delete_payment($1, $2, $3) as no`, [id, user.id, String(f.get("reason") ?? "")]))?.no ?? "";
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/payments?deleted=${encodeURIComponent(no)}`);
}

export type DueRow = { id: number; doc_no: string; doc_date: string; party_id: number; type: string; total: number; due: number };

/** একটি পার্টির বাকি চালান (আদায় ফর্মে দেখানোর জন্য) */
export async function partyDues(partyId: number): Promise<DueRow[]> {
  await requireUser();
  if (!Number.isInteger(partyId) || partyId <= 0) return [];
  return query<DueRow>(
    `select s.id, d.doc_no, to_char(d.doc_date, 'YYYY-MM-DD') as doc_date, s.party_id, s.type,
            s.total::float8 as total, s.due::float8 as due
       from invoice_status s join documents d on d.id = s.id
      where s.party_id = $1 and s.due > 0
      order by d.doc_date, d.id`, [partyId]);
}

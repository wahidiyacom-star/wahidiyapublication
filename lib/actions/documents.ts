"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireUser } from "@/lib/auth";
import { one, userMessage } from "@/lib/db";
import type { FormState } from "@/lib/constants";

export async function createDocument(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  let payload: unknown;
  try {
    payload = JSON.parse(String(f.get("payload") ?? ""));
  } catch {
    return { error: "ফর্মের তথ্য পড়া যায়নি। পাতাটি রিফ্রেশ করে আবার চেষ্টা করুন।" };
  }
  let id: number;
  try {
    const r = await one<{ id: number }>(`select post_document($1::jsonb, $2) as id`, [JSON.stringify(payload), user.id]);
    id = r!.id;
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/documents/${id}?saved=1`);
}

export async function voidDocument(id: number, _: FormState, f: FormData): Promise<FormState> {
  const user = await requireAdmin();
  try {
    await one(`select void_document($1, $2, $3)`, [id, user.id, String(f.get("reason") ?? "")]);
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/documents/${id}`);
}

/** অ্যাডমিন: বিদ্যমান চালান এডিট (ধরন বদলানো যায় না) */
export async function updateDocument(id: number, _: FormState, f: FormData): Promise<FormState> {
  const user = await requireAdmin();
  let payload: unknown;
  try {
    payload = JSON.parse(String(f.get("payload") ?? ""));
  } catch {
    return { error: "ফর্মের তথ্য পড়া যায়নি। পাতাটি রিফ্রেশ করে আবার চেষ্টা করুন।" };
  }
  try {
    await one(`select update_document($1, $2::jsonb, $3)`, [id, JSON.stringify(payload), user.id]);
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/documents/${id}?updated=1`);
}

/** অ্যাডমিন: চালান স্থায়ীভাবে মোছা (আগের অবস্থা অডিট লগে থাকে) */
export async function deleteDocument(id: number, _: FormState, f: FormData): Promise<FormState> {
  const user = await requireAdmin();
  let docNo = "";
  try {
    const r = await one<{ doc_no: string }>(`select delete_document($1, $2, $3) as doc_no`, [id, user.id, String(f.get("reason") ?? "")]);
    docNo = r?.doc_no ?? "";
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/documents?deleted=${encodeURIComponent(docNo)}`);
}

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

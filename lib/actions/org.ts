"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { query, userMessage } from "@/lib/db";
import type { FormState } from "@/lib/constants";

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const LOGO_MAX = 300 * 1024;

export async function saveOrg(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireAdmin();
  const s = (k: string, max = 300) => String(f.get(k) ?? "").trim().slice(0, max) || null;
  const name = s("name", 120);
  if (!name) return { error: "প্রতিষ্ঠানের নাম লিখুন।" };
  const email = s("email", 120);
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return { error: "ইমেইল ঠিকানা সঠিক নয়।" };
  let website = s("website", 200);
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;

  // লোগো: নতুন ফাইল দিলে বদলাবে, "লোগো সরান" টিক দিলে মুছবে, নইলে আগেরটাই থাকবে
  let logoSql = "logo";
  const params: unknown[] = [name, s("name_en", 120), s("tagline", 160), s("address", 400), s("phone", 80), email,
    website, s("trade_license", 80), s("bin", 80), s("invoice_note", 600), user.id];
  const file = f.get("logo");
  if (f.get("remove_logo") === "on") {
    logoSql = "null";
  } else if (file && typeof file === "object" && "size" in file && file.size > 0) {
    if (!LOGO_TYPES.includes(file.type)) return { error: "লোগো PNG, JPG বা WEBP ছবি হতে হবে।" };
    if (file.size > LOGO_MAX) return { error: "লোগোর আকার ৩০০ KB-এর কম হতে হবে। ছোট করে আবার দিন।" };
    const b64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    params.push(`data:${file.type};base64,${b64}`);
    logoSql = `$${params.length}`;
  }
  try {
    await query(
      `insert into org_profile (id) values (1) on conflict (id) do nothing`,
    );
    await query(
      `update org_profile set name=$1, name_en=$2, tagline=$3, address=$4, phone=$5, email=$6, website=$7,
              trade_license=$8, bin=$9, invoice_note=$10, updated_by=$11, updated_at=now(), logo=${logoSql}
        where id = 1`,
      params,
    );
  } catch (e) {
    const m = userMessage(e);
    return { error: /org_profile/.test(String((e as Error)?.message)) ? "ডেটাবেসে প্রোফাইল টেবিল নেই — Neon-এ db/migrations/003_org_profile.sql রান করুন।" : m };
  }
  revalidatePath("/", "layout");
  return { ok: "প্রতিষ্ঠানের প্রোফাইল সেভ হয়েছে। চালান, সাইডবার ও লগইন পাতায় নতুন তথ্য দেখাবে।" };
}

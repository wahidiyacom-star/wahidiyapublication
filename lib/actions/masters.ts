"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireUser } from "@/lib/auth";
import { one, query, userMessage } from "@/lib/db";
import { LOCATION_KINDS, PARTY_KINDS, type FormState } from "@/lib/constants";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function saveParty(id: number | null, _: FormState, f: FormData): Promise<FormState> {
  await requireUser();
  const name = str(f, "name");
  const kind = str(f, "kind");
  const disc = Number(str(f, "default_discount") || 0);
  if (!name) return { error: "নাম লিখুন।" };
  if (!(kind in PARTY_KINDS)) return { error: "ধরন বেছে নিন।" };
  if (!Number.isFinite(disc) || disc < 0 || disc > 100) return { error: "ছাড় ০ থেকে ১০০-এর মধ্যে হতে হবে।" };
  const vals = [name, kind, str(f, "phone") || null, str(f, "email") || null, str(f, "address") || null, disc, str(f, "note") || null];
  let pid = id;
  try {
    if (id) {
      await query(`update parties set name=$1, kind=$2, phone=$3, email=$4, address=$5, default_discount=$6, note=$7 where id=$8`, [...vals, id]);
    } else {
      pid = (await one<{ id: number }>(
        `insert into parties (name, kind, phone, email, address, default_discount, note) values ($1,$2,$3,$4,$5,$6,$7) returning id`, vals))!.id;
    }
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath("/parties");
  redirect(`/parties/${pid}`);
}

export async function setPartyActive(id: number, active: boolean) {
  await requireUser();
  await query(`update parties set active = $1 where id = $2`, [active, id]);
  revalidatePath(`/parties/${id}`);
}

export async function deleteParty(id: number) {
  await requireAdmin();
  const used = await one(`select 1 from documents where party_id = $1 limit 1`, [id]);
  if (used) redirect(`/parties/${id}?err=used`);
  await query(`delete from parties where id = $1`, [id]);
  revalidatePath("/parties");
  redirect("/parties");
}

export async function saveLocation(id: number | null, _: FormState, f: FormData): Promise<FormState> {
  await requireUser();
  const name = str(f, "name"), kind = str(f, "kind");
  if (!name) return { error: "লোকেশনের নাম লিখুন।" };
  if (!(kind in LOCATION_KINDS)) return { error: "ধরন বেছে নিন।" };
  try {
    if (id) await query(`update locations set name=$1, kind=$2, address=$3 where id=$4`, [name, kind, str(f, "address") || null, id]);
    else await query(`insert into locations (name, kind, address) values ($1,$2,$3)`, [name, kind, str(f, "address") || null]);
  } catch (e) {
    return { error: userMessage(e).replace("একই তথ্য", "এই নামে লোকেশন") };
  }
  revalidatePath("/locations");
  if (id) redirect("/locations");
  return { ok: `“${name}” যোগ হয়েছে।` };
}

export async function setLocationActive(id: number, active: boolean) {
  await requireUser();
  if (!active) {
    const r = await one<{ q: number }>(`select coalesce(sum(qty),0)::int as q from stock_balance where location_id = $1 and qty <> 0`, [id]);
    if ((r?.q ?? 0) !== 0) redirect(`/locations?err=stock`);
  }
  await query(`update locations set active = $1 where id = $2`, [active, id]);
  revalidatePath("/locations");
}

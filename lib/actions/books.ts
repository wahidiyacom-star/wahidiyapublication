"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireUser } from "@/lib/auth";
import { one, query, userMessage } from "@/lib/db";
import type { FormState } from "@/lib/constants";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const numOrNull = (f: FormData, k: string) => {
  const v = str(f, k);
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

export async function saveBook(id: number | null, _: FormState, f: FormData): Promise<FormState> {
  await requireUser();
  const title = str(f, "title"), author = str(f, "author");
  const isbn = str(f, "isbn").replace(/[\s-]/g, "") || null;
  const mrp = numOrNull(f, "mrp") ?? 0, cost = numOrNull(f, "cost") ?? 0;
  // বিক্রয় রেট দেওয়া থাকলে সেটাই চূড়ান্ত, ছাড় % তা থেকে হিসাব; না থাকলে ছাড় % থেকে রেট
  const discIn = numOrNull(f, "sale_discount") ?? 0;
  const rateIn = numOrNull(f, "sale_rate");
  const reorder = numOrNull(f, "reorder_level") ?? 0;
  const pages = numOrNull(f, "pages"), year = numOrNull(f, "pub_year");
  if (!title) return { error: "বইয়ের নাম লিখুন।" };
  if (!author) return { error: "লেখকের নাম লিখুন।" };
  if (isbn && !/^(97[89])?\d{9}[\dXx]$/.test(isbn)) return { error: "ISBN সঠিক নয় — ১০ বা ১৩ অঙ্কের হতে হবে।" };
  if ([mrp, cost, reorder].some((n) => Number.isNaN(n) || n < 0)) return { error: "দাম ও রি-অর্ডার লেভেল শূন্য বা তার বেশি সংখ্যা হতে হবে।" };
  if (Number.isNaN(pages) || Number.isNaN(year)) return { error: "পৃষ্ঠা ও সাল সংখ্যায় লিখুন।" };
  if (Number.isNaN(discIn) || discIn < 0 || discIn > 100) return { error: "ছাড় % ০ থেকে ১০০-এর মধ্যে হতে হবে।" };
  if (rateIn !== null && (Number.isNaN(rateIn) || rateIn < 0)) return { error: "বিক্রয় রেট শূন্য বা তার বেশি সংখ্যা হতে হবে।" };
  if (rateIn !== null && rateIn > mrp) return { error: "বিক্রয় রেট মুদ্রিত মূল্যের চেয়ে বেশি হতে পারে না।" };
  const saleRate = Math.round((rateIn ?? mrp * (1 - discIn / 100)) * 100) / 100;
  const saleDisc = mrp > 0 ? Math.round((1 - saleRate / mrp) * 10000) / 100 : 0;

  const producerId = Number(str(f, "producer_id")) || null;
  const vals = [title, str(f, "subtitle") || null, author, str(f, "translator") || null, isbn,
    str(f, "edition") || null, str(f, "category") || null, str(f, "format") || "হার্ডকভার",
    pages, year, mrp, cost, Math.round(reorder), producerId, saleRate, saleDisc];
  let bookId = id;
  try {
    if (id) {
      await query(
        `update books set title=$1, subtitle=$2, author=$3, translator=$4, isbn=$5, edition=$6, category=$7,
                format=$8, pages=$9, pub_year=$10, mrp=$11, cost=$12, reorder_level=$13, producer_id=$14,
                sale_rate=$15, sale_discount=$16, updated_at=now()
          where id=$17`, [...vals, id]);
    } else {
      const r = await one<{ id: number }>(
        `insert into books (title, subtitle, author, translator, isbn, edition, category, format, pages, pub_year, mrp, cost, reorder_level, producer_id, sale_rate, sale_discount)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning id`, vals);
      bookId = r!.id;
    }
  } catch (e) {
    return { error: userMessage(e) };
  }
  revalidatePath("/books");
  redirect(`/books/${bookId}`);
}

export async function setBookActive(id: number, active: boolean) {
  await requireUser();
  await query(`update books set active = $1, updated_at = now() where id = $2`, [active, id]);
  revalidatePath(`/books/${id}`);
}

export async function deleteBook(id: number) {
  await requireAdmin();
  const used = await one(`select 1 from document_lines where book_id = $1 limit 1`, [id]);
  if (used) redirect(`/books/${id}?err=used`);
  await query(`delete from books where id = $1`, [id]);
  revalidatePath("/books");
  redirect("/books");
}

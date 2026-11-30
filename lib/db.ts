import { neon } from "@neondatabase/serverless";

export type Row = Record<string, any>;

let client: ReturnType<typeof neon> | undefined;

function db() {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL এনভায়রনমেন্ট ভ্যারিয়েবল সেট করা নেই");
    client = neon(url);
  }
  return client;
}

/** প্যারামিটারসহ SQL চালায় ($1, $2 …)। সবসময় প্যারামিটার ব্যবহার করুন, স্ট্রিং জোড়া দেবেন না। */
export async function query<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await db().query(text, params)) as T[];
}

export async function one<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/** ডেটাবেসের ত্রুটিকে ব্যবহারকারীর বোঝার মতো বাংলা বার্তায় রূপান্তর করে। */
export function userMessage(e: unknown): string {
  const err = e as { message?: string; code?: string; constraint?: string };
  const msg = err?.message ?? String(e);
  const i = msg.indexOf("USER:");
  if (i >= 0) return msg.slice(i + 5).trim();
  if (err?.code === "23505") {
    if (String(err.constraint ?? msg).includes("isbn")) return "এই ISBN দিয়ে আগে থেকেই একটি বই আছে।";
    if (String(err.constraint ?? msg).includes("email")) return "এই ইমেইল দিয়ে আগে থেকেই একটি অ্যাকাউন্ট আছে।";
    return "একই তথ্য আগে থেকেই আছে (ডুপ্লিকেট)।";
  }
  if (err?.code === "23503") return "এটি অন্য রেকর্ডে ব্যবহৃত হয়েছে, তাই মোছা যাবে না।";
  if (err?.code === "23514") return "কিছু তথ্য সঠিক সীমার বাইরে। আবার দেখুন।";
  console.error(e);
  return "সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।";
}

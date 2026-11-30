import { neon } from "@neondatabase/serverless";

export type Row = Record<string, any>;

let client: ReturnType<typeof neon> | undefined;

/**
 * DATABASE_URL পরিষ্কার করে: Vercel-এ ভুল করে কোটেশন চিহ্ন, "psql " অংশ,
 * বা "DATABASE_URL=" সহ পেস্ট করা হলে সেগুলো সরিয়ে দেয়।
 */
export function cleanDatabaseUrl(raw: string | undefined): string {
  let url = (raw ?? "").trim();
  url = url.replace(/^DATABASE_URL\s*=\s*/i, "").replace(/^psql\s+/i, "").trim();
  url = url.replace(/^['"]+|['"]+$/g, "").trim();
  return url;
}

function db() {
  if (!client) {
    const url = cleanDatabaseUrl(process.env.DATABASE_URL);
    if (!url) {
      console.warn("[AI Studio] DATABASE_URL not set — using mock database");
      client = { query: async () => [] } as unknown as ReturnType<typeof neon>;
      return client;
    }
    client = neon(url);
  }
  return client;
}

/** লগইন পাতায় দেখানোর জন্য: সংযোগ কেন ব্যর্থ হলো তার নির্দিষ্ট কারণ। */
export function diagnoseDbError(e: unknown): { title: string; fix: string; detail: string } {
  const err = e as { message?: string; code?: string; cause?: { message?: string; code?: string } };
  const msg = `${err?.message ?? e} ${err?.cause?.message ?? ""}`;
  const code = err?.code ?? err?.cause?.code ?? "";
  const detail = `${code ? code + ": " : ""}${String(err?.message ?? e)}`
    .replace(/postgres(ql)?:\/\/\S+/gi, "postgresql://***").slice(0, 220);
  if (code === "NO_URL") return {
    title: "DATABASE_URL সেট করা নেই",
    fix: "Vercel → Project → Settings → Environment Variables-এ DATABASE_URL যোগ করুন (Production-এ টিক দিয়ে), তারপর Deployments থেকে Redeploy করুন। ভ্যারিয়েবল যোগ করার পর রিডিপ্লয় না করলে তা কাজ করে না।",
    detail,
  };
  if (/connection string format|Invalid URL|invalid connection string/i.test(msg)) return {
    title: "DATABASE_URL-এর ফরম্যাট ভুল",
    fix: "মানটি postgresql:// দিয়ে শুরু হতে হবে, কোনো কোটেশন চিহ্ন বা “psql” লেখা ছাড়া। Neon → Connect → Connection string থেকে আবার কপি করে বসান এবং Redeploy করুন।",
    detail,
  };
  if (code === "42P01" || /relation .* does not exist/i.test(msg)) return {
    title: "ডেটাবেসে টেবিল নেই — schema.sql রান হয়নি",
    fix: "Neon কনসোল → SQL Editor খুলুন, উপরে সঠিক ডেটাবেস (সাধারণত neondb) বাছাই করা আছে কি না দেখুন, তারপর db/schema.sql-এর পুরো লেখা পেস্ট করে Run চাপুন। এরপর এই পাতা রিফ্রেশ করুন।",
    detail,
  };
  if (code === "28P01" || /password authentication failed|authentication/i.test(msg)) return {
    title: "ডেটাবেসের পাসওয়ার্ড মেলেনি",
    fix: "Neon-এ পাসওয়ার্ড রিসেট হয়ে থাকলে নতুন connection string কপি করে Vercel-এ বসান এবং Redeploy করুন।",
    detail,
  };
  if (code === "3D000" || /database .* does not exist/i.test(msg)) return {
    title: "এই নামের ডেটাবেস নেই",
    fix: "connection string-এর শেষে /neondb (বা আপনার ডেটাবেসের নাম) ঠিক আছে কি না দেখুন।",
    detail,
  };
  if (/fetch failed|ENOTFOUND|getaddrinfo|ECONNREFUSED|timeout|endpoint .* (disabled|not found)/i.test(msg)) return {
    title: "Neon সার্ভারে পৌঁছানো যাচ্ছে না",
    fix: "connection string-এর হোস্ট নাম ঠিক আছে কি না, এবং Neon প্রজেক্ট/ব্রাঞ্চ মুছে বা বন্ধ হয়ে যায়নি তো — Neon ড্যাশবোর্ডে দেখুন।",
    detail,
  };
  return {
    title: "ডেটাবেসে সংযোগ হচ্ছে না",
    fix: "নিচের প্রযুক্তিগত বার্তাটি দেখুন; Vercel → Logs-এও বিস্তারিত আছে।",
    detail,
  };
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

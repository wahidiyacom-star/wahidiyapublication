import { cache } from "react";
import { one } from "./db";

export type Org = {
  name: string; name_en: string | null; tagline: string | null; address: string | null;
  phone: string | null; email: string | null; website: string | null;
  trade_license: string | null; bin: string | null; logo: string | null; invoice_note: string | null;
};

const EMPTY: Org = {
  name: "", name_en: null, tagline: null, address: null, phone: null, email: null,
  website: null, trade_license: null, bin: null, logo: null, invoice_note: null,
};

/**
 * প্রতিষ্ঠানের প্রোফাইল। সেটিংসে নাম না দেওয়া থাকলে (বা মাইগ্রেশন ০০৩ রান না হলে)
 * Vercel-এর PUBLISHER_NAME / PUBLISHER_ADDRESS ব্যবহার হয়।
 */
export const getOrg = cache(async (): Promise<Org & { displayName: string }> => {
  let org: Org = EMPTY;
  try {
    org = (await one<Org>(
      `select name, name_en, tagline, address, phone, email, website, trade_license, bin, logo, invoice_note
         from org_profile where id = 1`,
    )) ?? EMPTY;
  } catch {
    org = EMPTY;
  }
  return {
    ...org,
    address: org.address || process.env.PUBLISHER_ADDRESS || null,
    displayName: org.name || process.env.PUBLISHER_NAME || "প্রকাশনী",
  };
});

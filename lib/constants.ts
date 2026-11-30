export type DocType = "receive" | "dispatch" | "return" | "transfer" | "adjust" | "gift";

export const DOC_TYPES: Record<DocType, { label: string; short: string; tone: string; help: string; icon: string }> = {
  receive:  { label: "মুদ্রণ গ্রহণ", short: "গ্রহণ",   tone: "in",   icon: "inbox",  help: "উৎপাদক, প্রেস বা বাইন্ডার থেকে নতুন কপি গুদামে উঠল" },
  dispatch: { label: "বিক্রয় চালান", short: "বিক্রয়", tone: "out",  icon: "send",   help: "বইবিক্রেতা, পরিবেশক বা পাঠকের কাছে পাঠানো" },
  return:   { label: "ফেরত গ্রহণ",  short: "ফেরত",   tone: "ret",  icon: "undo",   help: "বিক্রেতার কাছ থেকে অবিক্রীত বা ত্রুটিপূর্ণ কপি ফেরত" },
  transfer: { label: "ট্রান্সফার",   short: "ট্রান্সফার", tone: "move", icon: "repeat", help: "এক লোকেশন থেকে আরেক লোকেশনে (যেমন বইমেলা স্টল)" },
  adjust:   { label: "স্টক সমন্বয়", short: "সমন্বয়", tone: "adj",  icon: "scale",  help: "গণনার পার্থক্য, নষ্ট বা হারানো কপি (+/−)" },
  gift:     { label: "উপহার / সৌজন্য", short: "উপহার", tone: "gift", icon: "gift", help: "বিনামূল্যে দেওয়া কপি — স্টক কমে, টাকার হিসাব হয় না" },
};
export const DOC_TYPE_KEYS = Object.keys(DOC_TYPES) as DocType[];
/** চালান নম্বরের উপসর্গ — ডেটাবেসের write_document ফাংশনের সাথে মিল রাখতে হবে */
export const DOC_PREFIX: Record<DocType, string> = { receive: "RCV", dispatch: "INV", return: "RTN", transfer: "TRF", adjust: "ADJ", gift: "GFT" };
export const formatDocNo = (type: DocType, year: number, seq: number) => `${DOC_PREFIX[type]}-${year}-${String(seq).padStart(5, "0")}`;
export const isDocType = (v: unknown): v is DocType => typeof v === "string" && v in DOC_TYPES;

export const LOCATION_KINDS: Record<string, string> = {
  warehouse: "গুদাম", showroom: "বিক্রয়কেন্দ্র", fair: "বইমেলা স্টল", other: "অন্যান্য",
};
export const PARTY_KINDS: Record<string, string> = {
  producer: "উৎপাদক / মালিক প্রকাশক", press: "প্রেস / বাইন্ডার", bookshop: "বইবিক্রেতা", distributor: "পরিবেশক", individual: "ব্যক্তি / পাঠক",
  author: "লেখক", wellwisher: "শুভাকাঙ্ক্ষী", other: "অন্যান্য",
};
export const BOOK_FORMATS = ["হার্ডকভার", "পেপারব্যাক", "বোর্ড বই", "অন্যান্য"];

export const PAGE_SIZE = 25;

export const PAY_METHODS: Record<string, string> = {
  cash: "নগদ", bkash: "বিকাশ", nagad: "নগদ (মোবাইল)", rocket: "রকেট", bank: "ব্যাংক", cheque: "চেক", other: "অন্যান্য",
};
/** পার্টির ব্যালান্সের লেখা: ধনাত্মক = পার্টির কাছে পাওনা, ঋণাত্মক = পার্টির কাছে দেনা */
export const balanceLabel = (b: number) => (b > 0.004 ? "পাওনা" : b < -0.004 ? "দেনা" : "হিসাব সমান");

export type FormState = { error?: string; ok?: string };

/** searchParams-এর একটি মান স্ট্রিং হিসেবে */
export function sp(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v ?? "").trim();
}
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

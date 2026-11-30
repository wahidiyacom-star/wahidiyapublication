const intFmt = new Intl.NumberFormat("en-IN");
const moneyFmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const priceFmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const dateFmt = new Intl.DateTimeFormat("bn-BD-u-nu-latn", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka",
});
const monthFmt = new Intl.DateTimeFormat("bn-BD-u-nu-latn", { month: "short", timeZone: "Asia/Dhaka" });

/** ১,২৩,৪৫৬ ধাঁচে সংখ্যা */
export const num = (n: unknown) => intFmt.format(Number(n) || 0);
/** ৳১,২৩,৪৫৬ (পূর্ণ টাকা) */
export const tk = (n: unknown) => {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? "−৳" : "৳") + moneyFmt.format(Math.abs(v));
};
/** ৳১২০.৫০ (দাম) */
export const price = (n: unknown) => "৳" + priceFmt.format(Number(n) || 0);

function toDate(d: unknown): Date | null {
  if (!d) return null;
  if (d instanceof Date) return d;
  const s = String(d);
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00+06:00` : s);
}
export const date = (d: unknown) => {
  const x = toDate(d);
  return x && !isNaN(+x) ? dateFmt.format(x) : "—";
};
const dateTimeFmt = new Intl.DateTimeFormat("bn-BD-u-nu-latn", {
  day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka",
});
export const dateTime = (d: unknown) => {
  const x = toDate(d);
  return x && !isNaN(+x) ? dateTimeFmt.format(x) : "—";
};
export const monthName = (d: unknown) => {
  const x = toDate(d);
  return x ? monthFmt.format(x) : "";
};
/** <input type="date"> এর জন্য YYYY-MM-DD (ঢাকা সময়) */
export function isoDate(d: unknown = new Date()): string {
  const x = toDate(d) ?? new Date();
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(x);
}

export const lineTotal = (qty: unknown, unitPrice: unknown, disc: unknown) =>
  (Number(qty) || 0) * (Number(unitPrice) || 0) * (1 - (Number(disc) || 0) / 100);

export const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

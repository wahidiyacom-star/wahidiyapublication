/** তারিখের দ্রুত বাছাই (ঢাকার সময়): আজ, এ মাস, গত মাস, এ বছর, শুরু থেকে */
export const ALL_FROM = "2000-01-01";

export function todayDhaka() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}

export function periodPresets(withAll = true) {
  const t = todayDhaka();
  const [y, m] = t.split("-").map(Number);
  const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1, mm = String(lm).padStart(2, "0");
  const list = [
    { key: "month", label: "এ মাস", from: `${t.slice(0, 8)}01`, to: t },
    { key: "last", label: "গত মাস", from: `${ly}-${mm}-01`, to: `${ly}-${mm}-${new Date(Date.UTC(ly, lm, 0)).getUTCDate()}` },
    { key: "year", label: "এ বছর", from: `${y}-01-01`, to: t },
  ];
  return withAll ? [...list, { key: "all", label: "শুরু থেকে", from: ALL_FROM, to: t }] : list;
}

const isDate = (s: string | null | undefined) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** from/to যাচাই; না থাকলে ডিফল্ট প্রিসেট */
export function pickRange(from: string | null | undefined, to: string | null | undefined, def: "month" | "all" = "month") {
  const p = periodPresets().find((x) => x.key === def)!;
  const f = isDate(from) ? from! : p.from;
  const t = isDate(to) ? to! : p.to;
  return f <= t ? { from: f, to: t } : { from: t, to: f };
}

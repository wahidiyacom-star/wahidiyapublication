"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { date, tk } from "@/lib/format";
import type { CashFlow } from "@/lib/cashflow";
import type { ApiClient } from "./api";

/** মোবাইল: নগদ প্রবাহ বিবরণী — শুরু → প্রাপ্তি → প্রদান → শেষ ব্যালান্স */

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const signed = (n: number) => (n < 0 ? `(${tk(-n)})` : tk(n));

function rangeOf(p: "today" | "month" | "last" | "year") {
  const t = today();
  const [y, m] = t.split("-").map(Number);
  if (p === "today") return { from: t, to: t };
  if (p === "year") return { from: `${y}-01-01`, to: t };
  if (p === "last") {
    const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1, mm = String(lm).padStart(2, "0");
    return { from: `${ly}-${mm}-01`, to: `${ly}-${mm}-${new Date(Date.UTC(ly, lm, 0)).getUTCDate()}` };
  }
  return { from: `${t.slice(0, 8)}01`, to: t };
}

export function CashFlowScreen({ api }: { api: ApiClient }) {
  const [period, setPeriod] = useState<"today" | "month" | "last" | "year">("month");
  const range = useMemo(() => rangeOf(period), [period]);
  const [cf, setCf] = useState<CashFlow | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr("");
    api.get<CashFlow>(`/cashflow?from=${range.from}&to=${range.to}`)
      .then((r) => { if (alive) setCf(r); })
      .catch((e) => { if (alive) setErr((e as Error).message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [api, range.from, range.to]);

  const row = (label: string, value: string, opts: { bold?: boolean; indent?: boolean; color?: string } = {}) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", paddingLeft: opts.indent ? 12 : 0, fontWeight: opts.bold ? 700 : 400 }}>
      <span>{label}</span><span style={{ fontVariantNumeric: "tabular-nums", color: opts.color, whiteSpace: "nowrap" }}>{value}</span>
    </div>
  );

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="seg" role="radiogroup" aria-label="সময়">
        {([["today", "আজ"], ["month", "এ মাস"], ["last", "গত মাস"], ["year", "এ বছর"]] as const).map(([k, l]) => (
          <label key={k}><input type="radio" name="cf_period" checked={period === k} onChange={() => setPeriod(k)} /><span>{l}</span></label>
        ))}
      </div>

      {err && <div className="alert alert-error"><Icon name="alert" size={17} /><span>{err}</span></div>}
      {loading && !cf ? <p className="muted small" style={{ textAlign: "center", padding: 20 }}>লোড হচ্ছে...</p> : cf && (
        <>
          <div className="mob-kpis">
            <div className="card mob-kpi"><div className="label"><Icon name="wallet" size={14} />শেষ ব্যালান্স</div><div className="val">{signed(cf.closing)}</div>
              <div className="sub">{date(cf.to)} পর্যন্ত</div></div>
            <div className="card mob-kpi"><div className="label"><Icon name="trending" size={14} />নিট প্রবাহ</div>
              <div className="val" style={{ color: cf.net >= 0 ? "var(--ok)" : "var(--danger)" }}>{cf.net >= 0 ? "+" : "−"}{tk(Math.abs(cf.net))}</div>
              <div className="sub">এলো {tk(cf.total_in)} · গেল {tk(cf.total_out)}</div></div>
          </div>

          <section className="card"><div className="card-body">
            <div className="small muted" style={{ marginBottom: 6 }}>{date(cf.from)} — {date(cf.to)}</div>
            {row("শুরুর ব্যালান্স", signed(cf.opening), { bold: true })}
            <div style={{ borderTop: "1px solid var(--border)", margin: "6px 0" }} />
            <div className="small" style={{ fontWeight: 700, color: "var(--ok)" }}>প্রাপ্তি (টাকা এলো)</div>
            {cf.inflows.length === 0 ? row("কোনো প্রাপ্তি নেই", "—", { indent: true }) : cf.inflows.map((l) => <div key={l.key}>{row(l.label, tk(l.amount), { indent: true })}</div>)}
            {row("মোট প্রাপ্তি", tk(cf.total_in), { bold: true })}
            <div style={{ borderTop: "1px solid var(--border)", margin: "6px 0" }} />
            <div className="small" style={{ fontWeight: 700, color: "var(--danger)" }}>প্রদান (টাকা গেল)</div>
            {cf.party_outflows.map((l) => <div key={l.key}>{row(l.label, `(${tk(l.amount)})`, { indent: true })}</div>)}
            {cf.expense_outflows.map((l) => <div key={l.key}>{row(`খরচ: ${l.label}`, `(${tk(l.amount)})`, { indent: true })}</div>)}
            {cf.total_out === 0 && row("কোনো প্রদান নেই", "—", { indent: true })}
            {row("মোট প্রদান", `(${tk(cf.total_out)})`, { bold: true })}
            <div style={{ borderTop: "2px solid var(--text)", margin: "8px 0 0" }} />
            {row("শেষ ব্যালান্স", signed(cf.closing), { bold: true })}
          </div></section>

          {cf.by_method.length > 0 && (
            <section className="card">
              <div className="card-head"><div><h2>কোথায় কত টাকা</h2><p>মাধ্যম অনুযায়ী শেষ ব্যালান্স</p></div></div>
              <div className="card-body">
                {cf.by_method.map((m) => (
                  <div key={m.method}>{row(m.label, signed(m.closing), { bold: true, color: m.closing < 0 ? "var(--danger)" : undefined })}
                    <div className="small muted" style={{ marginTop: -4, marginBottom: 6 }}>এলো {tk(m.inflow)} · গেল {tk(m.outflow)}</div></div>
                ))}
              </div>
            </section>
          )}

          <p className="hint">শুধু আসল টাকার লেনদেন ধরা হয়েছে; বাকিতে বিক্রি, উপহার ও মওকুফ এতে নেই। শুরুর ব্যালান্স সিস্টেমের প্রথম লেনদেন থেকে হিসাব।</p>
        </>
      )}
    </div>
  );
}

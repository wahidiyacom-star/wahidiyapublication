"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { PAY_METHODS } from "@/lib/constants";
import { date, tk } from "@/lib/format";
import type { ApiClient } from "./api";

/**
 * মোবাইল: খরচ লেখা, খরচের তালিকা, খাতভিত্তিক ও লাভ-ক্ষতি।
 * এন্ট্রি সবাই করতে পারেন; মোছা শুধু অ্যাডমিন (সার্ভারও যাচাই করে)।
 */

type Cat = { id: number; name: string; active: boolean; used: number };
type Exp = {
  id: number; exp_no: string; exp_date: string; category_id: number; category: string; amount: number;
  method: string; method_label: string; paid_to: string | null; reference: string | null; note: string | null;
  created_by_name: string | null;
};
type Summary = {
  total: number;
  by_category: { id: number; name: string; count: number; amount: number; share: number }[];
  profit: { sales: number; charges: number; cogs: number; gross_profit: number; expenses: number; gift_cost: number; net_profit: number };
};

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

function rangeOf(p: "month" | "last" | "year") {
  const t = today();
  const [y, m] = t.split("-").map(Number);
  if (p === "year") return { from: `${y}-01-01`, to: t };
  if (p === "last") {
    const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1;
    const mm = String(lm).padStart(2, "0");
    return { from: `${ly}-${mm}-01`, to: `${ly}-${mm}-${new Date(Date.UTC(ly, lm, 0)).getUTCDate()}` };
  }
  return { from: `${t.slice(0, 8)}01`, to: t };
}

export function ExpensesScreen({ api, isAdmin }: { api: ApiClient; isAdmin: boolean }) {
  const [period, setPeriod] = useState<"month" | "last" | "year">("month");
  const range = useMemo(() => rangeOf(period), [period]);
  const [view, setView] = useState<"list" | "cat" | "profit">("list");
  const [cats, setCats] = useState<Cat[]>([]);
  const [items, setItems] = useState<Exp[]>([]);
  const [sum, setSum] = useState<Summary | null>(null);
  const [catFilter, setCatFilter] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [open, setOpen] = useState<number | null>(null);

  // ফর্ম
  const [cat, setCat] = useState(0);
  const [amount, setAmount] = useState("");
  const [expDate, setExpDate] = useState(today());
  const [method, setMethod] = useState("cash");
  const [paidTo, setPaidTo] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [delReason, setDelReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const qs = new URLSearchParams({ from: range.from, to: range.to, limit: "200" });
      if (catFilter) qs.set("category", String(catFilter));
      const [c, l, s] = await Promise.all([
        api.get<Cat[]>("/expense-categories"),
        api.get<{ items: Exp[] }>(`/expenses?${qs}`),
        api.get<Summary>(`/expenses/summary?from=${range.from}&to=${range.to}`),
      ]);
      setCats(c);
      setItems(l.items);
      setSum(s);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [api, range.from, range.to, catFilter]);

  useEffect(() => { load(); }, [load]);

  const amt = Number(amount) || 0;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cat || amt <= 0) return;
    setSaving(true);
    setErr("");
    setOk("");
    try {
      const r = await api.post<Exp>("/expenses", {
        category_id: cat, amount: Math.round(amt * 100) / 100, exp_date: expDate, method,
        paid_to: paidTo.trim() || null, note: note.trim() || null,
      });
      setOk(`খরচ ${r.exp_no} সেভ হয়েছে — ${tk(r.amount)}`);
      setAmount("");
      setPaidTo("");
      setNote("");
      await load();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (x: Exp) => {
    if (!delReason.trim()) return;
    setErr("");
    try {
      await api.del(`/expenses/${x.id}?reason=${encodeURIComponent(delReason.trim())}`);
      setOk(`${x.exp_no} মুছে ফেলা হয়েছে`);
      setOpen(null);
      setDelReason("");
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const p = sum?.profit;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="seg" role="radiogroup" aria-label="সময়">
        {([["month", "এ মাস"], ["last", "গত মাস"], ["year", "এ বছর"]] as const).map(([k, l]) => (
          <label key={k}><input type="radio" name="exp_period" checked={period === k} onChange={() => setPeriod(k)} /><span>{l}</span></label>
        ))}
      </div>

      <div className="mob-kpis">
        <div className="card mob-kpi"><div className="label"><Icon name="receipt" size={14} />মোট খরচ</div><div className="val">{tk(sum?.total ?? 0)}</div>
          <div className="sub">{date(range.from)} — {date(range.to)}</div></div>
        <div className="card mob-kpi"><div className="label"><Icon name="trending" size={14} />{(p?.net_profit ?? 0) >= 0 ? "নিট লাভ" : "নিট ক্ষতি"}</div>
          <div className="val" style={{ color: (p?.net_profit ?? 0) >= 0 ? "var(--ok)" : "var(--danger)" }}>{tk(Math.abs(p?.net_profit ?? 0))}</div>
          <div className="sub">খরচ ও উপহার বাদে</div></div>
      </div>

      {err && <div className="alert alert-error"><Icon name="alert" size={17} /><span>{err}</span></div>}
      {ok && <div className="alert alert-ok"><Icon name="check" size={17} /><span>{ok}</span></div>}

      <form className="card" onSubmit={submit}>
        <div className="card-head"><div><h2>নতুন খরচ</h2><p>খাত বেছে নিয়ে টাকা লিখুন</p></div></div>
        <div className="card-body stack" style={{ gap: 12 }}>
          <div className="field">
            <label htmlFor="m_exp_cat">খরচের খাত<span className="req">*</span></label>
            <select className="select" id="m_exp_cat" value={cat || ""} onChange={(e) => setCat(Number(e.target.value) || 0)}>
              <option value="" disabled>খাত বেছে নিন…</option>
              {cats.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="m_exp_amt">টাকা ৳<span className="req">*</span></label>
            <input className="input num exp-amount" id="m_exp_amt" type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="field">
              <label htmlFor="m_exp_date">তারিখ</label>
              <input className="input" id="m_exp_date" type="date" max={today()} value={expDate} onChange={(e) => setExpDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="m_exp_method">মাধ্যম</label>
              <select className="select" id="m_exp_method" value={method} onChange={(e) => setMethod(e.target.value)}>
                {Object.entries(PAY_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="m_exp_to">কাকে দেওয়া হলো</label>
            <input className="input" id="m_exp_to" maxLength={120} value={paidTo} onChange={(e) => setPaidTo(e.target.value)} placeholder="যেমন: সুন্দরবন কুরিয়ার" />
          </div>
          <div className="field">
            <label htmlFor="m_exp_note">নোট</label>
            <input className="input" id="m_exp_note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary btn-block" style={{ minHeight: 44 }} disabled={saving || !cat || amt <= 0}>
            {saving ? "সেভ হচ্ছে..." : amt > 0 ? `${tk(amt)} খরচ সেভ করুন` : "খরচ সেভ করুন"}
          </button>
        </div>
      </form>

      <div className="seg" role="radiogroup" aria-label="দেখার ধরন">
        {([["list", "খরচের তালিকা"], ["cat", "খাতভিত্তিক"], ["profit", "লাভ-ক্ষতি"]] as const).map(([k, l]) => (
          <label key={k}><input type="radio" name="exp_view" checked={view === k} onChange={() => setView(k)} /><span>{l}</span></label>
        ))}
      </div>

      {loading ? <p className="muted small" style={{ textAlign: "center", padding: 20 }}>লোড হচ্ছে...</p> : view === "list" ? (
        <section className="card">
          {catFilter > 0 && (
            <div className="card-body small" style={{ display: "flex", justifyContent: "space-between" }}>
              <span>খাত: <b>{cats.find((c) => c.id === catFilter)?.name}</b> · {tk(items.reduce((a, r) => a + r.amount, 0))}</span>
              <button type="button" className="link" onClick={() => setCatFilter(0)}>সব খাত</button>
            </div>
          )}
          {items.length === 0 ? <div className="card-body muted small">এই সময়ে কোনো খরচ নেই।</div> : (
            <div className="mob-rows">
              {items.map((r) => (
                <div key={r.id}>
                  <button type="button" className="mob-row" onClick={() => { setOpen(open === r.id ? null : r.id); setDelReason(""); }}>
                    <span className="mob-row-ic is-info"><Icon name="receipt" size={17} /></span>
                    <div className="mob-row-main">
                      <div className="mob-row-title">{r.category}</div>
                      <div className="mob-row-meta">{[date(r.exp_date), r.paid_to, r.note].filter(Boolean).join(" · ")}</div>
                    </div>
                    <div className="mob-row-end"><b style={{ color: "var(--danger)" }}>{tk(r.amount)}</b><div className="small muted">{r.method_label}</div></div>
                  </button>
                  {open === r.id && (
                    <div className="card-body small stack" style={{ gap: 8, background: "var(--surface-2)" }}>
                      <div><span className="muted">নং:</span> <span className="mono">{r.exp_no}</span>{r.reference && <> · <span className="muted">রেফারেন্স:</span> {r.reference}</>}{r.created_by_name && <> · <span className="muted">লিখেছেন:</span> {r.created_by_name}</>}</div>
                      {isAdmin ? (
                        <div style={{ display: "flex", gap: 8 }}>
                          <input className="input" placeholder="মোছার কারণ" value={delReason} onChange={(e) => setDelReason(e.target.value)} />
                          <button type="button" className="btn btn-danger" disabled={!delReason.trim()} onClick={() => remove(r)}><Icon name="trash" size={15} />মুছুন</button>
                        </div>
                      ) : <span className="muted">ভুল হলে অ্যাডমিনকে জানান।</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      ) : view === "cat" ? (
        <section className="card"><div className="card-body">
          {!sum || sum.by_category.length === 0 ? <p className="muted small">এই সময়ে কোনো খরচ নেই।</p> : sum.by_category.map((c) => (
            <button key={c.id} type="button" onClick={() => { setCatFilter(c.id); setView("list"); }}
              style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: 0, padding: "0 0 12px", color: "inherit", font: "inherit", cursor: "pointer" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}><span>{c.name}</span><b>{tk(c.amount)}</b></div>
              <div className="cat-bar"><span style={{ width: `${Math.max(2, c.share)}%` }} /></div>
              <div className="small muted">{c.share}% · {c.count}টি খরচ</div>
            </button>
          ))}
        </div></section>
      ) : p && (
        <section className="card"><div className="card-body">
          <div className="invoice-sum" style={{ width: "100%" }}>
            <div><span>বই বিক্রি (ফেরত বাদে)</span><span>{tk(p.sales)}</span></div>
            {p.charges !== 0 && <div><span>চালানের চার্জ − বিশেষ ছাড়</span><span>{tk(p.charges)}</span></div>}
            <div><span>বিক্রিত বইয়ের উৎপাদন খরচ</span><span>−{tk(p.cogs)}</span></div>
            <div style={{ fontWeight: 700 }}><span>মোট লাভ</span><span>{tk(p.gross_profit)}</span></div>
            <div><span>চলমান খরচ</span><span>−{tk(p.expenses)}</span></div>
            {p.gift_cost > 0 && <div><span>উপহারের বইয়ের উৎপাদন মূল্য</span><span>−{tk(p.gift_cost)}</span></div>}
            <div className="grand"><span>{p.net_profit >= 0 ? "নিট লাভ" : "নিট ক্ষতি"}</span><span>{tk(Math.abs(p.net_profit))}</span></div>
          </div>
          <p className="hint" style={{ marginTop: 10 }}>বিক্রি ধরা হয়েছে চালানের তারিখে (বাকিসহ)।</p>
        </div></section>
      )}
    </div>
  );
}

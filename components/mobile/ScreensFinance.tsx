"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { PAY_METHODS, balanceLabel } from "@/lib/constants";
import { date, isoDate, num, tk } from "@/lib/format";
import type { ApiClient, DueItem, OrgInfo, PartyDetail, PartyItem, PaymentItem } from "./api";
import { ReceiptView } from "./ReceiptView";
import type { NavTarget } from "./ScreensPrimary";

export function PaymentsScreen({
  api,
  org = null,
  initialPartyId,
  initialDir = "in",
  initialDocId,
}: {
  api: ApiClient;
  org?: OrgInfo | null;
  initialPartyId?: number;
  initialDir?: "in" | "out";
  /** চালান থেকে "বাকি আদায়" চাপলে সেই চালান আগে থেকে বাছাই থাকে */
  initialDocId?: number;
}) {
  const [dir, setDir] = useState<"in" | "out">(initialDir);
  const [parties, setParties] = useState<PartyItem[]>([]);
  const [partyId, setPartyId] = useState<number>(initialPartyId ?? 0);
  const [partyDetail, setPartyDetail] = useState<PartyDetail | null>(null);
  const [docId, setDocId] = useState<number>(0);
  const [amount, setAmount] = useState("");
  const [waiver, setWaiver] = useState("");
  const [method, setMethod] = useState("cash");
  const [payDate, setPayDate] = useState(isoDate());
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [recent, setRecent] = useState<PaymentItem[]>([]);
  const [receipt, setReceipt] = useState<PaymentItem | null>(null);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  const loadBase = async () => {
    try {
      const [p, pm] = await Promise.all([
        api.get<PartyItem[]>("/parties"),
        api.get<{ items: PaymentItem[] }>("/payments?limit=15"),
      ]);
      setParties(p);
      setRecent(pm.items);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  useEffect(() => {
    loadBase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setDir(initialDir);
  }, [initialDir]);

  useEffect(() => {
    if (initialPartyId) setPartyId(initialPartyId);
  }, [initialPartyId]);

  useEffect(() => {
    setDocId(0);
    if (!partyId) {
      setPartyDetail(null);
      return;
    }
    api.get<PartyDetail>(`/parties/${partyId}`).then((pd) => {
      setPartyDetail(pd);
      // চালান থেকে এলে: সেই চালান বাছাই ও তার বাকি টাকা বসানো
      const d = initialDocId ? pd.dues.find((x) => x.id === initialDocId) : undefined;
      if (d && partyId === initialPartyId) { setDocId(d.id); setAmount((a) => a || String(d.due)); }
    }).catch(() => setPartyDetail(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, partyId]);

  const openReceipt = async (id: number) => {
    setErr("");
    try {
      setReceipt(await api.get<PaymentItem>(`/payments/${id}`));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setSaving(true);
    try {
      const created = await api.post<PaymentItem>("/payments", {
        direction: dir,
        party_id: partyId,
        amount: Number(amount) || 0,
        waiver: Number(waiver) || 0,
        method,
        pay_date: payDate,
        reference: reference.trim(),
        note: note.trim(),
        document_id: docId || null,
      });
      setReceipt(created);
      setAmount("");
      setWaiver("");
      setReference("");
      setNote("");
      await loadBase();
      if (partyId) {
        api.get<PartyDetail>(`/parties/${partyId}`).then(setPartyDetail).catch(() => {});
      }
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      {receipt && (
        <ReceiptView r={receipt} org={org} onClose={() => setReceipt(null)} />
      )}

      {err && <div className="alert alert-error">{err}</div>}

      <form className="card card-body stack" style={{ gap: 12 }} onSubmit={submit}>
        <div className="seg">
          <label>
            <input type="radio" name="pdir" checked={dir === "in"} onChange={() => setDir("in")} />
            <span>আদায় (পার্টি দিল)</span>
          </label>
          <label>
            <input type="radio" name="pdir" checked={dir === "out"} onChange={() => setDir("out")} />
            <span>পরিশোধ (আমরা দিলাম)</span>
          </label>
        </div>

        <div className="field">
          <label>পার্টি *</label>
          <select className="select" required value={partyId} onChange={(e) => setPartyId(Number(e.target.value))}>
            <option value={0}>পার্টি বেছে নিন</option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {Math.abs(p.balance) > 0.004 ? ` (${balanceLabel(p.balance)} ${tk(Math.abs(p.balance))})` : ""}
              </option>
            ))}
          </select>
        </div>

        {partyDetail && (
          <div style={{ padding: "8px 10px", borderRadius: 8, background: "var(--surface-2)", border: "1px solid var(--border)", fontSize: 13.5 }}>
            <div>
              বর্তমান {balanceLabel(partyDetail.balance)}: <b>{tk(Math.abs(partyDetail.balance))}</b>
            </div>
            {partyDetail.dues.length > 0 && (
              <div className="field" style={{ marginTop: 8 }}>
                <label className="small">নির্দিষ্ট চালান (ঐচ্ছিক)</label>
                <select className="select input-sm" value={docId} onChange={(e) => setDocId(Number(e.target.value))}>
                  <option value={0}>সবচেয়ে পুরনো বাকি থেকে শোধ হবে</option>
                  {partyDetail.dues.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.doc_no} ({date(d.doc_date)}) — বাকি {tk(d.due)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div className="field">
            <label>{dir === "in" ? "আদায় ৳" : "পরিশোধ ৳"}</label>
            <input className="input num" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="field">
            <label>মওকুফ ৳</label>
            <input className="input num" type="number" min={0} step="0.01" value={waiver} onChange={(e) => setWaiver(e.target.value)} />
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div className="field">
            <label>মাধ্যম</label>
            <select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(PAY_METHODS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>তারিখ</label>
            <input className="input" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label>রেফারেন্স / TrxID</label>
          <input className="input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="বিকাশ/নগদ/চেক নং" />
        </div>
        <div className="field">
          <label>নোট</label>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        <button type="submit" className="btn btn-primary btn-block" disabled={saving || !partyId || ((Number(amount) || 0) + (Number(waiver) || 0)) <= 0}>
          {saving ? "সেভ হচ্ছে..." : dir === "in" ? "আদায় সেভ করুন" : "পরিশোধ সেভ করুন"}
        </button>
      </form>

      <section className="card">
        <div className="card-head"><h3>সাম্প্রতিক আদায় ও পরিশোধ</h3></div>
        {recent.length === 0 ? (
          <div className="card-body muted small">কোনো রসিদ নেই।</div>
        ) : (
          <div className="card-body stack" style={{ gap: 8 }}>
            {recent.map((r) => (
              <div key={r.id} role="button" tabIndex={0} title="রসিদ দেখুন"
                onClick={() => openReceipt(r.id)} onKeyDown={(e) => { if (e.key === "Enter") openReceipt(r.id); }}
                style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed var(--border)", paddingBottom: 8, cursor: "pointer" }}>
                <div>
                  <span className={`badge ${r.direction === "in" ? "tone-in" : "tone-out"}`} style={{ marginRight: 6 }}>
                    {r.direction === "in" ? "আদায়" : "পরিশোধ"}
                  </span>
                  <span className="mono small">{r.pay_no}</span>
                  <div className="small">{r.party} · {date(r.pay_date)}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <b>{tk(r.amount)}</b>
                  {r.waiver > 0 && <div className="small muted">মওকুফ {tk(r.waiver)}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function DuesScreen({ api, onNavigate }: { api: ApiClient; onNavigate: (t: NavTarget) => void }) {
  const [rows, setRows] = useState<DueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    setLoading(true);
    api
      .get<DueItem[]>("/dues")
      .then(setRows)
      .catch((e) => setErr((e as Error).message))
      .finally(() => setLoading(false));
  }, [api]);

  return (
    <div className="stack" style={{ gap: 12 }}>
      {err && <div className="alert alert-error">{err}</div>}
      {loading ? (
        <div className="card card-body muted">লোড হচ্ছে...</div>
      ) : rows.length === 0 ? (
        <div className="card card-body muted">কোনো বকেয়া বা দেনা নেই।</div>
      ) : (
        <div className="mob-list">
          {rows.map((r) => (
            <div key={r.id} className="mob-item" style={{ flexDirection: "column", alignItems: "stretch" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{r.name}</div>
                  <div className="small muted">
                    {r.kind_label}{r.phone ? ` · ${r.phone}` : ""}
                  </div>
                  {r.oldest && <div className="small muted">পুরনো বাকি: {date(r.oldest)}</div>}
                </div>
                <div style={{ textAlign: "right" }}>
                  <b style={{ color: r.balance > 0 ? "var(--warn)" : "var(--info)", fontSize: 16 }}>
                    {balanceLabel(r.balance)} {tk(Math.abs(r.balance))}
                  </b>
                  {r.last_pay && <div className="small muted">শেষ আদায়: {date(r.last_pay)}</div>}
                </div>
              </div>
              <div className="actions" style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-sm" onClick={() => onNavigate({ tab: "parties", partyId: r.id })}>
                  লেজার দেখুন
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onNavigate({ tab: "payments", partyId: r.id, dir: r.balance < 0 ? "out" : "in" })}
                >
                  {r.balance < 0 ? "পরিশোধ" : "আদায়"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReportsScreen({ api }: { api: ApiClient }) {
  const today = isoDate();
  const monthStart = `${today.slice(0, 8)}01`;
  const [tab, setTab] = useState<"sales" | "parties" | "payments" | "gifts" | "stock">("sales");
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [data, setData] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    let live = true;
    setLoading(true);
    setErr("");
    const path =
      tab === "stock"
        ? "/stock"
        : `/reports/${tab}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
    api
      .get(path)
      .then((res) => {
        if (live) setData(res);
      })
      .catch((e) => {
        if (live) setErr((e as Error).message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [api, tab, from, to]);

  const d = data as Record<string, unknown> | null;

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div style={{ overflowX: "auto" }}>
        <div className="seg" style={{ flexWrap: "nowrap" }}>
          {[
            ["sales", "বই বিক্রি"],
            ["parties", "পার্টি"],
            ["payments", "আদায়/পরিশোধ"],
            ["gifts", "উপহার"],
            ["stock", "স্টক"],
          ].map(([k, label]) => (
            <label key={k}>
              <input type="radio" name="rtab" checked={tab === k} onChange={() => setTab(k as typeof tab)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>

      {tab !== "stock" && (
        <div className="card card-body" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div className="field">
            <label>শুরু</label>
            <input className="input input-sm" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="field">
            <label>শেষ</label>
            <input className="input input-sm" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
      )}

      {err && <div className="alert alert-error">{err}</div>}

      {loading ? (
        <div className="card card-body muted">রিপোর্ট লোড হচ্ছে...</div>
      ) : !d ? null : tab === "sales" ? (
        (() => {
          const r = d as { totals: { sold: number; returned: number; net_copies: number; value: number; cost: number }; items: { id: number; title: string; sold: number; returned: number; value: number; cost: number }[] };
          return (
            <div className="stack" style={{ gap: 10 }}>
              <div className="mob-kpis">
                <div className="card mob-kpi"><div className="label">নিট কপি</div><div className="val">{num(r.totals.net_copies)}</div><div className="sub">প্রেরণ {num(r.totals.sold)} · ফেরত {num(r.totals.returned)}</div></div>
                <div className="card mob-kpi"><div className="label">নিট বিক্রয়</div><div className="val">{tk(r.totals.value)}</div><div className="sub">খরচ {tk(r.totals.cost)}</div></div>
              </div>
              <div className="mob-list">
                {r.items.map((x) => (
                  <div key={x.id} className="mob-item">
                    <div>
                      <div style={{ fontWeight: 600 }}>{x.title}</div>
                      <div className="small muted">প্রেরণ {num(x.sold)} · ফেরত {num(x.returned)}</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <b>{tk(x.value)}</b>
                      <div className="small muted">লাভ {tk(x.value - x.cost)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()
      ) : tab === "parties" ? (
        (() => {
          const r = d as { items: { id: number; name: string; kind_label: string; net_copies: number; net_value: number }[] };
          return (
            <div className="mob-list">
              {r.items.map((x) => (
                <div key={x.id} className="mob-item">
                  <div>
                    <div style={{ fontWeight: 600 }}>{x.name}</div>
                    <div className="small muted">{x.kind_label} · {num(x.net_copies)} কপি</div>
                  </div>
                  <b>{tk(x.net_value)}</b>
                </div>
              ))}
            </div>
          );
        })()
      ) : tab === "payments" ? (
        (() => {
          const r = d as { totals: { in_amount: number; in_waiver: number; out_amount: number }; items: PaymentItem[] };
          return (
            <div className="stack" style={{ gap: 10 }}>
              <div className="mob-kpis">
                <div className="card mob-kpi"><div className="label">মোট আদায়</div><div className="val">{tk(r.totals.in_amount)}</div><div className="sub">মওকুফ {tk(r.totals.in_waiver)}</div></div>
                <div className="card mob-kpi"><div className="label">মোট পরিশোধ</div><div className="val">{tk(r.totals.out_amount)}</div></div>
              </div>
              <div className="mob-list">
                {r.items.map((x) => (
                  <div key={x.id} className="mob-item">
                    <div>
                      <div style={{ fontWeight: 600 }}>{x.party}</div>
                      <div className="small muted">{x.pay_no} · {date(x.pay_date)} · {x.method_label}</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <b style={{ color: x.direction === "in" ? "var(--ok)" : "var(--info)" }}>{tk(x.amount)}</b>
                      {x.waiver > 0 && <div className="small muted">মওকুফ {tk(x.waiver)}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()
      ) : tab === "gifts" ? (
        (() => {
          const r = d as { totals: { copies: number; cost_value: number; mrp_value: number }; docs: { id: number; doc_no: string; doc_date: string; recipient: string | null; copies: number; cost_value: number }[] };
          return (
            <div className="stack" style={{ gap: 10 }}>
              <div className="mob-kpis">
                <div className="card mob-kpi"><div className="label">উপহার (উৎপাদন খরচে)</div><div className="val">{tk(r.totals.cost_value)}</div><div className="sub">{num(r.totals.copies)} কপি</div></div>
                <div className="card mob-kpi"><div className="label">মুদ্রিত মূল্যে</div><div className="val">{tk(r.totals.mrp_value)}</div></div>
              </div>
              <div className="mob-list">
                {r.docs.map((x) => (
                  <div key={x.id} className="mob-item">
                    <div>
                      <div className="mono" style={{ fontWeight: 600 }}>{x.doc_no}</div>
                      <div className="small muted">{x.recipient ?? "—"} · {date(x.doc_date)}</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <b>{num(x.copies)} কপি</b>
                      <div className="small muted">{tk(x.cost_value)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()
      ) : (
        (() => {
          const r = d as { books: { id: number; title: string; author: string; total: number; value: number }[] };
          return (
            <div className="mob-list">
              {r.books.map((b) => (
                <div key={b.id} className="mob-item">
                  <div>
                    <div style={{ fontWeight: 600 }}>{b.title}</div>
                    <div className="small muted">{b.author}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <b>{num(b.total)} কপি</b>
                    <div className="small muted">{tk(b.value)}</div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()
      )}
    </div>
  );
}

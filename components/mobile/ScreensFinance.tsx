"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { PAY_METHODS, balanceLabel } from "@/lib/constants";
import { date, isoDate, num, tk } from "@/lib/format";
import type { ApiClient, DueItem, OrgInfo, PartyDetail, PartyItem, PaymentItem } from "./api";
import { ReceiptView } from "./ReceiptView";
import { PartyPickerSheet, type NavTarget } from "./ScreensPrimary";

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
  initialDocId?: number;
}) {
  const [dir, setDir] = useState<"in" | "out">(initialDir);
  const [parties, setParties] = useState<PartyItem[]>([]);
  const [partyId, setPartyId] = useState<number>(initialPartyId ?? 0);
  const [partySheetOpen, setPartySheetOpen] = useState(false);
  const [partyDetail, setPartyDetail] = useState<PartyDetail | null>(null);
  const [docId, setDocId] = useState<number>(initialDocId ?? 0);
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
    if (initialDocId) setDocId(initialDocId);
  }, [initialDocId]);

  useEffect(() => {
    if (!partyId) {
      setPartyDetail(null);
      return;
    }
    api.get<PartyDetail>(`/parties/${partyId}`).then(setPartyDetail).catch(() => setPartyDetail(null));
  }, [api, partyId]);

  const selectedParty = parties.find((p) => p.id === partyId) ?? null;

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

  const openReceipt = async (id: number) => {
    setErr("");
    try {
      setReceipt(await api.get<PaymentItem>(`/payments/${id}`));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (receipt) {
    return (
      <div className="stack" style={{ gap: 14 }}>
        <ReceiptView r={receipt} org={org} onClose={() => setReceipt(null)} />
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 14 }}>

      {err && <div className="alert alert-error" style={{ marginBottom: 0 }}>{err}</div>}

      <form className="card" onSubmit={submit}>
        <div className="card-head">
          <div>
            <h2>নতুন রসিদ</h2>
            <p>আদায় সবচেয়ে পুরনো বাকি চালান থেকে শোধ হয়</p>
          </div>
        </div>
        <div className="card-body stack" style={{ gap: 12 }}>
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
            <label>পার্টি <span className="req">*</span></label>
            <button type="button" className="mob-picker-btn" onClick={() => setPartySheetOpen(true)}>
              <div style={{ minWidth: 0 }}>
                {selectedParty ? (
                  <>
                    <div style={{ fontWeight: 600 }}>{selectedParty.name}</div>
                    <div className="small muted">
                      {selectedParty.phone ? `${selectedParty.phone} · ` : ""}
                      {balanceLabel(selectedParty.balance)} {tk(Math.abs(selectedParty.balance))}
                    </div>
                  </>
                ) : (
                  <span className="muted">নাম বা মোবাইল দিয়ে পার্টি খুঁজুন</span>
                )}
              </div>
              <Icon name="search" size={16} className="muted" />
            </button>
          </div>

          {partyDetail && partyDetail.dues.length > 0 && (
            <div className="field">
              <label>নির্দিষ্ট চালান (ঐচ্ছিক)</label>
              <select className="select" value={docId} onChange={(e) => setDocId(Number(e.target.value))}>
                <option value={0}>সবচেয়ে পুরনো বাকি থেকে শোধ হবে</option>
                {partyDetail.dues.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.doc_no} ({date(d.doc_date)}) — বাকি {tk(d.due)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="field">
              <label>{dir === "in" ? "আদায় ৳" : "পরিশোধ ৳"}</label>
              <input className="input num" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
            </div>
            <div className="field">
              <label>মওকুফ ৳</label>
              <input className="input num" type="number" min={0} step="0.01" value={waiver} onChange={(e) => setWaiver(e.target.value)} placeholder="0" />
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

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="field">
              <label>রেফারেন্স / TrxID</label>
              <input className="input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="বিকাশ/নগদ/চেক" />
            </div>
            <div className="field">
              <label>নোট</label>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-block" style={{ minHeight: 44 }} disabled={saving || !partyId || ((Number(amount) || 0) + (Number(waiver) || 0)) <= 0}>
            {saving ? "সেভ হচ্ছে..." : dir === "in" ? "আদায় সেভ করুন" : "পরিশোধ সেভ করুন"}
          </button>
        </div>
      </form>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>সাম্প্রতিক আদায় ও পরিশোধ</h2>
            <p>সর্বশেষ ১৫টি রসিদ</p>
          </div>
        </div>
        {recent.length === 0 ? (
          <div className="card-body muted small">কোনো রসিদ নেই।</div>
        ) : (
          <div className="mob-rows">
            {recent.map((r) => (
              <button key={r.id} type="button" className="mob-row" onClick={() => openReceipt(r.id)}>
                <span className={`mob-row-ic ${r.direction === "in" ? "is-ok" : "is-info"}`}>
                  <Icon name="wallet" size={17} />
                </span>
                <div className="mob-row-main">
                  <div className="mob-row-title">
                    {r.party}
                    <span className="muted small mono" style={{ marginLeft: 6 }}>· {r.pay_no}</span>
                  </div>
                  <div className="mob-row-meta">
                    {r.direction === "in" ? "আদায়" : "পরিশোধ"} · {r.method_label} · {date(r.pay_date)}
                  </div>
                </div>
                <div className="mob-row-end" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div>
                    <b style={{ color: r.direction === "in" ? "var(--ok)" : "var(--info)" }}>{tk(r.amount)}</b>
                    {r.waiver > 0 && <div className="small muted">মওকুফ {tk(r.waiver)}</div>}
                  </div>
                  <Icon name="chevron" size={15} className="muted" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {partySheetOpen && (
        <PartyPickerSheet
          parties={parties}
          selectedId={partyId}
          onSelect={(p) => {
            setDocId(0);
            setPartyId(p ? p.id : 0);
          }}
          onClose={() => setPartySheetOpen(false)}
        />
      )}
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

  const totalReceivable = rows.reduce((a, r) => a + (r.balance > 0 ? r.balance : 0), 0);
  const totalPayable = rows.reduce((a, r) => a + (r.balance < 0 ? -r.balance : 0), 0);

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="mob-kpis" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <div className="card mob-kpi">
          <div className="label">মোট পাওনা</div>
          <div className="val" style={{ color: "var(--warn)" }}>{tk(totalReceivable)}</div>
          <div className="sub">ক্রেতা ও পরিবেশকদের কাছে</div>
        </div>
        <div className="card mob-kpi">
          <div className="label">আমাদের দেনা</div>
          <div className="val" style={{ color: "var(--info)" }}>{tk(totalPayable)}</div>
          <div className="sub">প্রেস ও উৎপাদক</div>
        </div>
      </div>

      {err && <div className="alert alert-error" style={{ marginBottom: 0 }}>{err}</div>}

      <section className="card">
        <div className="card-head">
          <div>
            <h2>বকেয়া ও দেনা তালিকা</h2>
            <p>{num(rows.length)}টি পার্টির হিসাব চালু আছে</p>
          </div>
        </div>
        {loading ? (
          <div className="card-body muted">লোড হচ্ছে...</div>
        ) : rows.length === 0 ? (
          <div className="empty">
            <div className="ic"><Icon name="check" size={20} /></div>
            <b>কোনো বকেয়া বা দেনা নেই</b>
          </div>
        ) : (
          <div className="mob-rows">
            {rows.map((r) => (
              <div key={r.id} style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 11, minWidth: 0 }}>
                    <span className={`mob-row-ic ${r.balance > 0 ? "is-warn" : "is-info"}`} style={{ marginTop: 2 }}>
                      <Icon name="users" size={17} />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div className="mob-row-title">{r.name}</div>
                      <div className="mob-row-meta">
                        {r.kind_label}{r.phone ? ` · ${r.phone}` : ""}
                      </div>
                    {(r.oldest || r.last_pay) && (
                      <div className="mob-row-meta">
                        {r.oldest ? `পুরনো বাকি: ${date(r.oldest)}` : ""}
                        {r.oldest && r.last_pay ? " · " : ""}
                        {r.last_pay ? `শেষ আদায়: ${date(r.last_pay)}` : ""}
                      </div>
                    )}
                    </div>
                  </div>
                  <div className="mob-row-end">
                    <b style={{ color: r.balance > 0 ? "var(--warn)" : "var(--info)", fontSize: 15.5 }}>
                      {balanceLabel(r.balance)} {tk(Math.abs(r.balance))}
                    </b>
                  </div>
                </div>
                <div className="actions" style={{ marginTop: 10 }}>
                  <button type="button" className="btn btn-sm" onClick={() => onNavigate({ tab: "parties", partyId: r.id })}>
                    লেজার দেখুন
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => onNavigate({ tab: "payments", partyId: r.id, dir: r.balance < 0 ? "out" : "in" })}
                  >
                    {r.balance < 0 ? "পরিশোধ" : "আদায় করুন"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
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
    <div className="stack" style={{ gap: 14 }}>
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
              <span style={{ whiteSpace: "nowrap" }}>{label}</span>
            </label>
          ))}
        </div>
      </div>

      {tab !== "stock" && (
        <div className="card card-body" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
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

      {err && <div className="alert alert-error" style={{ marginBottom: 0 }}>{err}</div>}

      {loading ? (
        <div className="card card-body muted">রিপোর্ট লোড হচ্ছে...</div>
      ) : !d ? null : tab === "sales" ? (
        (() => {
          const r = d as {
            totals: { sold: number; returned: number; net_copies: number; value: number; cost: number };
            items: { id: number; title: string; sold: number; returned: number; value: number; cost: number }[];
          };
          const maxV = Math.max(1, ...r.items.map((x) => x.value));
          return (
            <div className="stack" style={{ gap: 12 }}>
              <div className="mob-kpis" style={{ gridTemplateColumns: "1fr 1fr" }}>
                <div className="card mob-kpi"><div className="label">নিট কপি</div><div className="val">{num(r.totals.net_copies)}</div><div className="sub">প্রেরণ {num(r.totals.sold)} · ফেরত {num(r.totals.returned)}</div></div>
                <div className="card mob-kpi"><div className="label">নিট বিক্রয়</div><div className="val">{tk(r.totals.value)}</div><div className="sub">খরচ {tk(r.totals.cost)} · লাভ {tk(r.totals.value - r.totals.cost)}</div></div>
              </div>
              <section className="card">
                <div className="card-head"><h2>বইভিত্তিক বিক্রয়</h2></div>
                <div className="card-body bars">
                  {r.items.length === 0 ? <div className="small muted">এই সময়ে বিক্রয় নেই।</div> : r.items.map((x) => (
                    <div key={x.id} className="bar-row">
                      <div className="top">
                        <span>{x.title}</span>
                        <span className="num">{tk(x.value)}</span>
                      </div>
                      <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(0, (x.value / maxV) * 100)}%` }} /></div>
                      <div className="small muted" style={{ marginTop: 3 }}>
                        প্রেরণ {num(x.sold)} · ফেরত {num(x.returned)} · লাভ {tk(x.value - x.cost)}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          );
        })()
      ) : tab === "parties" ? (
        (() => {
          const r = d as { items: { id: number; name: string; kind_label: string; net_copies: number; net_value: number }[] };
          const maxV = Math.max(1, ...r.items.map((x) => x.net_value));
          return (
            <section className="card">
              <div className="card-head"><h2>পার্টিভিত্তিক বিক্রয়</h2></div>
              <div className="card-body bars">
                {r.items.length === 0 ? <div className="small muted">তথ্য নেই।</div> : r.items.map((x) => (
                  <div key={x.id} className="bar-row">
                    <div className="top">
                      <span>{x.name}</span>
                      <span className="num">{tk(x.net_value)}</span>
                    </div>
                    <div className="bar-track"><div className="bar-fill alt" style={{ width: `${Math.max(0, (x.net_value / maxV) * 100)}%` }} /></div>
                    <div className="small muted" style={{ marginTop: 3 }}>{x.kind_label} · {num(x.net_copies)} কপি</div>
                  </div>
                ))}
              </div>
            </section>
          );
        })()
      ) : tab === "payments" ? (
        (() => {
          const r = d as { totals: { in_amount: number; in_waiver: number; out_amount: number }; items: PaymentItem[] };
          return (
            <div className="stack" style={{ gap: 12 }}>
              <div className="mob-kpis" style={{ gridTemplateColumns: "1fr 1fr" }}>
                <div className="card mob-kpi"><div className="label">মোট আদায়</div><div className="val" style={{ color: "var(--ok)" }}>{tk(r.totals.in_amount)}</div><div className="sub">মওকুফ {tk(r.totals.in_waiver)}</div></div>
                <div className="card mob-kpi"><div className="label">মোট পরিশোধ</div><div className="val" style={{ color: "var(--info)" }}>{tk(r.totals.out_amount)}</div></div>
              </div>
              <section className="card">
                <div className="card-head"><h2>লেনদেন তালিকা</h2></div>
                <div className="mob-rows">
                  {r.items.length === 0 ? <div className="card-body small muted">তথ্য নেই।</div> : r.items.map((x) => (
                    <div key={x.id} className="mob-row" style={{ cursor: "default" }}>
                      <div className="mob-row-main">
                        <div className="mob-row-title">{x.party}</div>
                        <div className="mob-row-meta">{x.pay_no} · {date(x.pay_date)} · {x.method_label}</div>
                      </div>
                      <div className="mob-row-end">
                        <b style={{ color: x.direction === "in" ? "var(--ok)" : "var(--info)" }}>{tk(x.amount)}</b>
                        {x.waiver > 0 && <div className="small muted">মওকুফ {tk(x.waiver)}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          );
        })()
      ) : tab === "gifts" ? (
        (() => {
          const r = d as { totals: { copies: number; cost_value: number; mrp_value: number }; docs: { id: number; doc_no: string; doc_date: string; recipient: string | null; copies: number; cost_value: number }[] };
          return (
            <div className="stack" style={{ gap: 12 }}>
              <div className="mob-kpis" style={{ gridTemplateColumns: "1fr 1fr" }}>
                <div className="card mob-kpi"><div className="label">উপহার (খরচে)</div><div className="val">{tk(r.totals.cost_value)}</div><div className="sub">{num(r.totals.copies)} কপি</div></div>
                <div className="card mob-kpi"><div className="label">মুদ্রিত মূল্যে</div><div className="val">{tk(r.totals.mrp_value)}</div></div>
              </div>
              <section className="card">
                <div className="card-head"><h2>উপহার চালান</h2></div>
                <div className="mob-rows">
                  {r.docs.length === 0 ? <div className="card-body small muted">উপহার চালান নেই।</div> : r.docs.map((x) => (
                    <div key={x.id} className="mob-row" style={{ cursor: "default" }}>
                      <div className="mob-row-main">
                        <div className="mob-row-title mono">{x.doc_no}</div>
                        <div className="mob-row-meta">{x.recipient ?? "—"} · {date(x.doc_date)}</div>
                      </div>
                      <div className="mob-row-end">
                        <b>{num(x.copies)} কপি</b>
                        <div className="small muted">{tk(x.cost_value)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          );
        })()
      ) : (
        (() => {
          const r = d as { books: { id: number; title: string; author: string; total: number; value: number }[] };
          const maxC = Math.max(1, ...r.books.map((b) => b.total));
          return (
            <section className="card">
              <div className="card-head"><h2>বর্তমান স্টক</h2></div>
              <div className="card-body bars">
                {r.books.length === 0 ? <div className="small muted">স্টক নেই।</div> : r.books.map((b) => (
                  <div key={b.id} className="bar-row">
                    <div className="top">
                      <span>{b.title}</span>
                      <span className="num">{num(b.total)} কপি</span>
                    </div>
                    <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(0, (b.total / maxC) * 100)}%` }} /></div>
                    <div className="small muted" style={{ marginTop: 3 }}>{b.author} · মূল্য {tk(b.value)}</div>
                  </div>
                ))}
              </div>
            </section>
          );
        })()
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { PARTY_KINDS, balanceLabel } from "@/lib/constants";
import { date, num, price, tk } from "@/lib/format";
import type {
  ApiClient,
  BookDetail,
  BookItem,
  LocationItem,
  MetaInfo,
  PartyDetail,
  PartyItem,
  SummaryData,
} from "./api";

export type NavTarget =
  | { tab: "home" }
  | { tab: "books" }
  | { tab: "pos"; partyId?: number; type?: "dispatch" | "gift" }
  | { tab: "parties"; partyId?: number }
  | { tab: "invoices"; docId?: number }
  | { tab: "payments"; partyId?: number; dir?: "in" | "out"; docId?: number }
  | { tab: "dues" }
  | { tab: "reports" };

export function DashboardScreen({
  api,
  onNavigate,
}: {
  api: ApiClient;
  onNavigate: (t: NavTarget) => void;
}) {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const load = async () => {
    setLoading(true);
    setErr("");
    try {
      const s = await api.get<SummaryData>("/summary");
      setSummary(s);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="stack" style={{ gap: 14 }}>
      {err && (
        <div className="alert alert-error" role="alert">
          <Icon name="alert" size={16} />
          <span>{err}</span>
        </div>
      )}

      <div className="mob-actions">
        <button type="button" className="mob-act" onClick={() => onNavigate({ tab: "pos", type: "dispatch" })}>
          <span className="ic"><Icon name="send" size={18} /></span>
          নতুন বিক্রয়
        </button>
        <button type="button" className="mob-act" onClick={() => onNavigate({ tab: "payments", dir: "in" })}>
          <span className="ic"><Icon name="wallet" size={18} /></span>
          টাকা আদায়
        </button>
        <button type="button" className="mob-act" onClick={() => onNavigate({ tab: "pos", type: "gift" })}>
          <span className="ic"><Icon name="gift" size={18} /></span>
          উপহার চালান
        </button>
        <button type="button" className="mob-act" onClick={() => onNavigate({ tab: "dues" })}>
          <span className="ic"><Icon name="receipt" size={18} /></span>
          বকেয়া তালিকা
        </button>
        <button type="button" className="mob-act" onClick={() => onNavigate({ tab: "invoices" })}>
          <span className="ic"><Icon name="file" size={18} /></span>
          সব চালান
        </button>
        <button type="button" className="mob-act" onClick={() => onNavigate({ tab: "reports" })}>
          <span className="ic"><Icon name="chart" size={18} /></span>
          রিপোর্ট
        </button>
      </div>

      {loading && !summary ? (
        <div className="card card-body muted">লোড হচ্ছে...</div>
      ) : summary ? (
        <div className="mob-kpis">
          <div className="card mob-kpi">
            <div className="label">আজকের নিট বিক্রি</div>
            <div className="val">{tk(summary.sales_today)}</div>
            <div className="sub">আদায় {tk(summary.collected_today)}</div>
          </div>
          <div className="card mob-kpi">
            <div className="label">এ মাসের বিক্রি</div>
            <div className="val">{tk(summary.sales_month)}</div>
            <div className="sub">স্টকে {num(summary.copies)} কপি</div>
          </div>
          <button
            type="button"
            className="card mob-kpi"
            style={{ textAlign: "left", cursor: "pointer" }}
            onClick={() => onNavigate({ tab: "dues" })}
          >
            <div className="label">বাজারে পাওনা</div>
            <div className="val" style={{ color: "var(--warn)" }}>{tk(summary.receivable)}</div>
            <div className="sub">তালিকা দেখুন →</div>
          </button>
          <div className="card mob-kpi">
            <div className="label">আমাদের দেনা</div>
            <div className="val" style={{ color: "var(--info)" }}>{tk(summary.payable)}</div>
            <div className="sub">প্রেস ও উৎপাদক</div>
          </div>
          <button
            type="button"
            className="card mob-kpi"
            style={{ textAlign: "left", cursor: "pointer" }}
            onClick={() => onNavigate({ tab: "books" })}
          >
            <div className="label">স্টক মূল্য (খরচে)</div>
            <div className="val">{tk(summary.stock_cost_value)}</div>
            <div className="sub">MRP {tk(summary.stock_mrp_value)}</div>
          </button>
          <button
            type="button"
            className="card mob-kpi"
            style={{ textAlign: "left", cursor: "pointer" }}
            onClick={() => onNavigate({ tab: "books" })}
          >
            <div className="label">কম স্টক বই</div>
            <div className="val" style={{ color: summary.low_stock > 0 ? "var(--danger)" : "var(--ok)" }}>
              {num(summary.low_stock)}
            </div>
            <div className="sub">{num(summary.titles)}টি সক্রিয় বই</div>
          </button>
        </div>
      ) : null}

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button type="button" className="btn btn-sm btn-ghost" onClick={load} disabled={loading}>
          রিফ্রেশ করুন
        </button>
      </div>
    </div>
  );
}

export function BooksScreen({ api }: { api: ApiClient }) {
  const [q, setQ] = useState("");
  const [locationId, setLocationId] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [books, setBooks] = useState<BookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [detail, setDetail] = useState<BookDetail | null>(null);

  useEffect(() => {
    api.get<LocationItem[]>("/locations").then(setLocations).catch(() => {});
  }, [api]);

  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      setLoading(true);
      setErr("");
      try {
        const qs = new URLSearchParams();
        if (q.trim()) qs.set("q", q.trim());
        if (locationId) qs.set("location", locationId);
        if (showAll) qs.set("all", "1");
        const data = await api.get<BookItem[]>(`/books?${qs.toString()}`);
        if (live) setBooks(data);
      } catch (e) {
        if (live) setErr((e as Error).message);
      } finally {
        if (live) setLoading(false);
      }
    }, 180);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [api, q, locationId, showAll]);

  const openBook = async (id: number) => {
    setErr("");
    try {
      const b = await api.get<BookDetail>(`/books/${id}`);
      setDetail(b);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="card card-body stack" style={{ gap: 10 }}>
        <div className="input-icon">
          <Icon name="search" size={16} />
          <input
            className="input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="বইয়ের নাম, লেখক বা ISBN খুঁজুন"
          />
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select className="select" value={locationId} onChange={(e) => setLocationId(e.target.value)} style={{ flex: 1 }}>
            <option value="">সব লোকেশন</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({num(l.copies)})
              </option>
            ))}
          </select>
          <label className="check" style={{ whiteSpace: "nowrap" }}>
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
            <span>আর্কাইভসহ</span>
          </label>
        </div>
      </div>

      {err && <div className="alert alert-error">{err}</div>}

      {loading ? (
        <div className="card card-body muted">বই খোঁজা হচ্ছে...</div>
      ) : books.length === 0 ? (
        <div className="card card-body muted">কোনো বই পাওয়া যায়নি।</div>
      ) : (
        <div className="mob-list">
          {books.map((b) => (
            <button key={b.id} type="button" className="mob-item" onClick={() => openBook(b.id)}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>
                  {b.title}
                  {!b.active && <span className="badge plain tone-neutral" style={{ marginLeft: 6 }}>আর্কাইভ</span>}
                </div>
                <div className="small muted">{b.author}{b.isbn ? ` · ${b.isbn}` : ""}</div>
                <div className="small muted" style={{ marginTop: 3 }}>
                  মুদ্রিত {price(b.mrp)} · পাইকারী {price(b.wholesale_rate)} · খুচরা {price(b.sale_rate)}
                </div>
              </div>
              <div style={{ textAlign: "right", flex: "none" }}>
                <div style={{ fontWeight: 700, fontSize: 17, color: b.stock <= 0 ? "var(--danger)" : b.reorder_level > 0 && b.stock <= b.reorder_level ? "var(--warn)" : undefined }}>
                  {num(b.stock)}
                </div>
                <div className="small muted">কপি</div>
              </div>
            </button>
          ))}
        </div>
      )}

      {detail && (
        <div className="mob-sheet" onClick={() => setDetail(null)}>
          <div className="mob-sheet-box" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
              <div>
                <h2>{detail.title}</h2>
                <p className="small muted">{detail.author}{detail.translator ? ` · ${detail.translator}` : ""}</p>
              </div>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setDetail(null)}>
                <Icon name="x" size={16} />
              </button>
            </div>
            <dl className="dl" style={{ marginTop: 14 }}>
              <dt>ISBN</dt><dd className="mono">{detail.isbn ?? "—"}</dd>
              <dt>উৎপাদক</dt><dd>{detail.producer_name ?? "নিজস্ব প্রকাশনা"}</dd>
              <dt>মুদ্রিত মূল্য</dt><dd>{price(detail.mrp)}</dd>
              <dt>পাইকারী দর</dt><dd>{price(detail.wholesale_rate)}</dd>
              <dt>খুচরা দর</dt><dd>{price(detail.sale_rate)}</dd>
              <dt>উৎপাদন খরচ</dt><dd>{price(detail.cost)}</dd>
              <dt>মোট মজুদ</dt><dd><b>{num(detail.stock_total)} কপি</b></dd>
            </dl>
            <h3 style={{ marginTop: 16, marginBottom: 8 }}>লোকেশনভিত্তিক মজুদ</h3>
            <div className="loc-grid">
              {detail.stock.map((s) => (
                <div key={s.location_id} className="loc-card">
                  <div className="small muted">{s.location}</div>
                  <div className="q" style={{ color: s.qty <= 0 ? "var(--danger)" : undefined }}>{num(s.qty)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function PartiesScreen({
  api,
  meta,
  initialPartyId,
  onNavigate,
}: {
  api: ApiClient;
  meta: MetaInfo | null;
  initialPartyId?: number;
  onNavigate: (t: NavTarget) => void;
}) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [parties, setParties] = useState<PartyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [selected, setSelected] = useState<PartyDetail | null>(null);
  const [editing, setEditing] = useState<Partial<PartyItem> | null>(null);
  const [saving, setSaving] = useState(false);

  const kinds = meta?.party_kinds ?? PARTY_KINDS;

  const loadParties = async () => {
    setLoading(true);
    setErr("");
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (kind) qs.set("kind", kind);
      setParties(await api.get<PartyItem[]>(`/parties?${qs.toString()}`));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(loadParties, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, kind]);

  const openParty = async (id: number) => {
    setErr("");
    try {
      setSelected(await api.get<PartyDetail>(`/parties/${id}`));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  useEffect(() => {
    if (initialPartyId) openParty(initialPartyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPartyId]);

  const saveParty = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setErr("");
    try {
      const payload = {
        name: editing.name ?? "",
        kind: editing.kind ?? "individual",
        phone: editing.phone ?? null,
        email: editing.email ?? null,
        address: editing.address ?? null,
        default_discount: Number(editing.default_discount ?? 0),
        note: null,
      };
      const res = editing.id
        ? await api.put<PartyItem>(`/parties/${editing.id}`, payload)
        : await api.post<PartyItem>("/parties", payload);
      setEditing(null);
      await loadParties();
      await openParty(res.id);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (selected) {
    return (
      <div className="stack" style={{ gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => setSelected(null)}>
            <Icon name="back" size={15} />তালিকায় ফিরুন
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setEditing(selected)}>
            <Icon name="edit" size={15} />এডিট
          </button>
        </div>

        <section className="card card-body">
          <h2>{selected.name}</h2>
          <p className="small muted">{kinds[selected.kind] ?? selected.kind}{selected.phone ? ` · ${selected.phone}` : ""}</p>
          {selected.address && <p className="small muted" style={{ marginTop: 4 }}>{selected.address}</p>}
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="muted small">{balanceLabel(selected.balance)}</span>
            <b style={{ fontSize: 20, color: selected.balance > 0 ? "var(--warn)" : selected.balance < 0 ? "var(--info)" : undefined }}>
              {tk(Math.abs(selected.balance))}
            </b>
          </div>
          <div className="actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate({ tab: "pos", partyId: selected.id, type: "dispatch" })}>
              নতুন বিক্রয়
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate({ tab: "payments", partyId: selected.id, dir: selected.balance < 0 ? "out" : "in" })}>
              {selected.balance < 0 ? "পরিশোধ" : "টাকা আদায়"}
            </button>
          </div>
        </section>

        {selected.dues.length > 0 && (
          <section className="card">
            <div className="card-head"><h3>বাকি চালান ({num(selected.dues.length)})</h3></div>
            <div className="card-body stack" style={{ gap: 8 }}>
              {selected.dues.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="mob-item"
                  onClick={() => onNavigate({ tab: "invoices", docId: d.id })}
                >
                  <div>
                    <div className="mono" style={{ fontWeight: 600 }}>{d.doc_no}</div>
                    <div className="small muted">{date(d.doc_date)} · মোট {tk(d.total)}</div>
                  </div>
                  <b style={{ color: "var(--danger)" }}>বাকি {tk(d.due)}</b>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="card">
          <div className="card-head"><h3>লেজার (সর্বশেষ ১০০)</h3></div>
          {selected.ledger.length === 0 ? (
            <div className="card-body muted small">এখনো কোনো লেনদেন নেই।</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>তারিখ</th><th>রেফ</th><th className="num">টাকা</th><th className="num">ব্যালান্স</th></tr></thead>
                <tbody>
                  {selected.ledger.map((l, i) => (
                    <tr key={i}>
                      <td className="nowrap small">{date(l.entry_date)}</td>
                      <td className="mono small">{l.ref_no}</td>
                      <td className="num small" style={{ color: l.amount > 0 ? "var(--warn)" : "var(--ok)" }}>
                        {l.amount > 0 ? "+" : "−"}{tk(Math.abs(l.amount))}
                      </td>
                      <td className="num small"><b>{l.running < 0 ? "−" : ""}{tk(Math.abs(l.running))}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {editing && renderPartySheet()}
      </div>
    );
  }

  function renderPartySheet() {
    if (!editing) return null;
    return (
      <div className="mob-sheet" onClick={() => setEditing(null)}>
        <form className="mob-sheet-box stack" style={{ gap: 12 }} onClick={(e) => e.stopPropagation()} onSubmit={saveParty}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2>{editing.id ? "পার্টি এডিট" : "নতুন পার্টি"}</h2>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(null)}>
              <Icon name="x" size={16} />
            </button>
          </div>
          {err && <div className="alert alert-error">{err}</div>}
          <div className="field">
            <label>নাম *</label>
            <input className="input" required value={editing.name ?? ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
          </div>
          <div className="field">
            <label>ধরন</label>
            <select className="select" value={editing.kind ?? "individual"} onChange={(e) => setEditing({ ...editing, kind: e.target.value })}>
              {Object.entries(kinds).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>মোবাইল নম্বর</label>
            <input className="input" value={editing.phone ?? ""} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} placeholder="017..." />
          </div>
          <div className="field">
            <label>ডিফল্ট ছাড় (%)</label>
            <input className="input num" type="number" min={0} max={100} step="0.01" value={editing.default_discount ?? 0} onChange={(e) => setEditing({ ...editing, default_discount: Number(e.target.value) })} />
          </div>
          <div className="field">
            <label>ঠিকানা</label>
            <input className="input" value={editing.address ?? ""} onChange={(e) => setEditing({ ...editing, address: e.target.value })} />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
            {saving ? "সেভ হচ্ছে..." : "সেভ করুন"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="card card-body stack" style={{ gap: 10 }}>
        <div style={{ display: "flex", gap: 8 }}>
          <div className="input-icon" style={{ flex: 1 }}>
            <Icon name="search" size={16} />
            <input
              className="input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="নাম বা মোবাইল নম্বর (যেমন ০১৭...)"
            />
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setEditing({ kind: "individual", default_discount: 0 })}>
            <Icon name="plus" size={16} />নতুন
          </button>
        </div>
        <select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">সব ধরন</option>
          {Object.entries(kinds).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </div>

      {err && <div className="alert alert-error">{err}</div>}

      {loading ? (
        <div className="card card-body muted">লোড হচ্ছে...</div>
      ) : parties.length === 0 ? (
        <div className="card card-body muted">কোনো পার্টি পাওয়া যায়নি।</div>
      ) : (
        <div className="mob-list">
          {parties.map((p) => (
            <button key={p.id} type="button" className="mob-item" onClick={() => openParty(p.id)}>
              <div>
                <div style={{ fontWeight: 600 }}>{p.name}</div>
                <div className="small muted">{kinds[p.kind] ?? p.kind}{p.phone ? ` · ${p.phone}` : ""}</div>
              </div>
              <div style={{ textAlign: "right", flex: "none" }}>
                {Math.abs(p.balance) < 0.005 ? (
                  <span className="small muted">—</span>
                ) : (
                  <b style={{ color: p.balance > 0 ? "var(--warn)" : "var(--info)" }}>
                    {balanceLabel(p.balance)} {tk(Math.abs(p.balance))}
                  </b>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {editing && renderPartySheet()}
    </div>
  );
}

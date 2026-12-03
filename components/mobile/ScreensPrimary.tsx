"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { DOC_TYPES, PARTY_KINDS, balanceLabel, isDocType } from "@/lib/constants";
import { date, num, price, tk } from "@/lib/format";
import type {
  ApiClient,
  ApiUser,
  BookDetail,
  BookItem,
  DocumentSummary,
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
  | { tab: "expenses" }
  | { tab: "cashflow" }
  | { tab: "reports" };

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
function normPhone(s: string) {
  let d = s.replace(/[০-৯]/g, (ch) => String(BN_DIGITS.indexOf(ch))).replace(/[\s\-()]/g, "");
  if (d.startsWith("+880")) d = "0" + d.slice(4);
  else if (d.startsWith("880") && d.length >= 12) d = "0" + d.slice(3);
  return d.toLowerCase();
}

export function PartyPickerSheet({
  parties,
  selectedId,
  optionalLabel,
  onSelect,
  onClose,
}: {
  parties: PartyItem[];
  selectedId: number;
  optionalLabel?: string;
  onSelect: (party: PartyItem | null) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const phoneNeedle = normPhone(q);

  const filtered = parties.filter((p) => {
    if (!needle) return true;
    if (p.name.toLowerCase().includes(needle)) return true;
    if (p.phone && normPhone(p.phone).includes(phoneNeedle || needle)) return true;
    return false;
  });

  return (
    <div className="mob-sheet" onClick={onClose}>
      <div className="mob-sheet-box stack" style={{ gap: 10 }} onClick={(e) => e.stopPropagation()}>
        <div className="mob-handle" aria-hidden="true" />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>পার্টি বাছাই করুন</h2>
          <button type="button" className="mob-hit" style={{ color: "var(--text)" }} onClick={onClose} aria-label="বন্ধ করুন">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="input-icon">
          <Icon name="search" size={16} />
          <input
            className="input"
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="পার্টির নাম বা মোবাইল নম্বর লিখুন"
          />
        </div>
        <div className="card" style={{ maxHeight: "55dvh", overflowY: "auto" }}>
          <div className="mob-rows">
            {optionalLabel && (
              <button
                type="button"
                className="mob-row"
                onClick={() => {
                  onSelect(null);
                  onClose();
                }}
              >
                <div className="mob-row-main">
                  <div className="mob-row-title muted">{optionalLabel}</div>
                </div>
                {selectedId === 0 && <Icon name="check" size={17} />}
              </button>
            )}
            {filtered.length === 0 ? (
              <div className="card-body small muted">কোনো পার্টি পাওয়া যায়নি।</div>
            ) : (
              filtered.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="mob-row"
                  style={p.id === selectedId ? { background: "var(--brand-soft)" } : undefined}
                  onClick={() => {
                    onSelect(p);
                    onClose();
                  }}
                >
                  <div className="mob-row-main">
                    <div className="mob-row-title">{p.name}</div>
                    <div className="mob-row-meta">
                      {PARTY_KINDS[p.kind] ?? p.kind}
                      {p.phone ? ` · ${p.phone}` : ""}
                      {p.default_discount > 0 ? ` · ${p.default_discount}% ছাড়` : ""}
                    </div>
                  </div>
                  <div className="mob-row-end">
                    {Math.abs(p.balance) > 0.004 ? (
                      <span className="small" style={{ fontWeight: 700, color: p.balance > 0 ? "var(--warn)" : "var(--info)" }}>
                        {balanceLabel(p.balance)} {tk(Math.abs(p.balance))}
                      </span>
                    ) : (
                      <span className="small muted">—</span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DashboardScreen({
  api,
  user,
  onNavigate,
}: {
  api: ApiClient;
  user: ApiUser;
  onNavigate: (t: NavTarget) => void;
}) {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [recentDocs, setRecentDocs] = useState<DocumentSummary[]>([]);
  const [lowBooks, setLowBooks] = useState<BookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const load = async () => {
    setLoading(true);
    setErr("");
    try {
      const [s, docs, books] = await Promise.all([
        api.get<SummaryData>("/summary"),
        api.get<{ items: DocumentSummary[] }>("/documents?limit=5").catch(() => ({ items: [] })),
        api.get<BookItem[]>("/books").catch(() => []),
      ]);
      setSummary(s);
      setRecentDocs(docs.items);
      setLowBooks(books.filter((b) => b.reorder_level > 0 && b.stock <= b.reorder_level).slice(0, 5));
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

  const hour = new Date().getHours();
  const greet = hour < 12 ? "শুভ সকাল" : hour < 17 ? "শুভ দুপুর" : "শুভ সন্ধ্যা";
  const firstName = user.name.split(" ")[0] || user.name;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <section className="mob-hero-card">
        <div className="mob-hero-top">
          <div>
            <div className="mob-hero-kicker">{greet}, {firstName} · এ মাসের নিট বিক্রি</div>
            <div className="mob-hero-val">{summary ? tk(summary.sales_month) : "লোড হচ্ছে..."}</div>
          </div>
          <button
            type="button"
            className="mob-hero-refresh"
            onClick={load}
            disabled={loading}
            aria-label="হিসাব রিফ্রেশ করুন"
            title="রিফ্রেশ"
          >
            <Icon name="refresh" size={18} />
          </button>
        </div>

        <div className="mob-hero-tiles">
          <button
            type="button"
            className="mob-hero-tile"
            onClick={() => onNavigate({ tab: "pos", type: "dispatch" })}
          >
            <div>
              <div className="tl">আজকের বিক্রি</div>
              <div className="tv">{summary ? tk(summary.sales_today) : "—"}</div>
            </div>
            <Icon name="plus" size={17} />
          </button>
          <button
            type="button"
            className="mob-hero-tile"
            onClick={() => onNavigate({ tab: "payments", dir: "in" })}
          >
            <div>
              <div className="tl">আজকের আদায়</div>
              <div className="tv">{summary ? tk(summary.collected_today) : "—"}</div>
            </div>
            <Icon name="wallet" size={17} />
          </button>
        </div>

        <div className="mob-hero-subtiles">
          <button type="button" className="mob-hero-sub" onClick={() => onNavigate({ tab: "dues" })}>
            <div className="tl">বাজারে পাওনা</div>
            <div className="tv" style={{ color: "#bdf2df" }}>{summary ? tk(summary.receivable) : "—"}</div>
          </button>
          <button type="button" className="mob-hero-sub" onClick={() => onNavigate({ tab: "payments", dir: "out" })}>
            <div className="tl">আমাদের দেনা</div>
            <div className="tv" style={{ color: "#ffe0b2" }}>{summary ? tk(summary.payable) : "—"}</div>
          </button>
        </div>

        {summary && (
          <div className="mob-hero-foot">
            <span>মজুদ: <b>{num(summary.copies)}</b> কপি · {num(summary.titles)}টি বই</span>
            <button
              type="button"
              onClick={() => onNavigate({ tab: "books" })}
              style={{
                border: 0,
                background: "transparent",
                color: summary.low_stock > 0 ? "#ffe0b2" : "#bdf2df",
                fontWeight: 600,
                fontSize: 12,
                cursor: "pointer",
                padding: 0,
              }}
            >
              {summary.low_stock > 0 ? `${num(summary.low_stock)}টি রি-অর্ডার দরকার →` : "সব স্টক স্বাভাবিক →"}
            </button>
          </div>
        )}
      </section>

      {err && (
        <div className="alert alert-error" style={{ marginBottom: 0 }} role="alert">
          <Icon name="alert" size={16} />
          <span>{err}</span>
        </div>
      )}

      <div className="mob-strip" role="region" aria-label="দ্রুত কাজ">
        <button type="button" className="mob-strip-card is-accent" onClick={() => onNavigate({ tab: "pos", type: "dispatch" })}>
          <span className="mob-strip-ic"><Icon name="plus" size={17} /></span>
          <b>নতুন বিক্রয়</b>
        </button>
        <button type="button" className="mob-strip-card" onClick={() => onNavigate({ tab: "payments", dir: "in" })}>
          <span className="mob-strip-ic"><Icon name="wallet" size={17} /></span>
          <b>টাকা আদায়</b>
        </button>
        <button type="button" className="mob-strip-card" onClick={() => onNavigate({ tab: "pos", type: "gift" })}>
          <span className="mob-strip-ic"><Icon name="gift" size={17} /></span>
          <b>উপহার চালান</b>
        </button>
        <button type="button" className="mob-strip-card" onClick={() => onNavigate({ tab: "invoices" })}>
          <span className="mob-strip-ic"><Icon name="file" size={17} /></span>
          <b>সব চালান</b>
        </button>
        <button type="button" className="mob-strip-card" onClick={() => onNavigate({ tab: "dues" })}>
          <span className="mob-strip-ic"><Icon name="receipt" size={17} /></span>
          <b>বকেয়া তালিকা</b>
        </button>
        <button type="button" className="mob-strip-card" onClick={() => onNavigate({ tab: "reports" })}>
          <span className="mob-strip-ic"><Icon name="chart" size={17} /></span>
          <b>রিপোর্ট ও স্টক</b>
        </button>
      </div>

      {loading && !summary ? (
        <div className="card card-body muted">হিসাব লোড হচ্ছে...</div>
      ) : summary ? (
        <div className="mob-kpis">
          <button type="button" className="card mob-kpi" onClick={() => onNavigate({ tab: "books" })}>
            <div className="label"><Icon name="layers" size={14} />স্টকে মোট কপি</div>
            <div className="val">{num(summary.copies)}</div>
            <div className="sub">{num(summary.titles)}টি সক্রিয় বই</div>
          </button>
          <div className="card mob-kpi">
            <div className="label"><Icon name="wallet" size={14} />স্টক মূল্য (খরচে)</div>
            <div className="val">{tk(summary.stock_cost_value)}</div>
            <div className="sub">মুদ্রিত মূল্যে {tk(summary.stock_mrp_value)}</div>
          </div>
          <button
            type="button"
            className="card mob-kpi"
            onClick={() => onNavigate({ tab: "books" })}
          >
            <div className="label"><Icon name="alert" size={14} />রি-অর্ডার দরকার</div>
            <div className="val" style={{ color: summary.low_stock > 0 ? "var(--warn)" : "var(--ok)" }}>
              {num(summary.low_stock)}
            </div>
            <div className="sub">{summary.low_stock > 0 ? "কম স্টক বই →" : "সব স্টক ঠিক আছে"}</div>
          </button>
        </div>
      ) : null}

      <div className="mob-dash-grid">
        <section className="card">
          <div className="card-head">
            <div>
              <h2>সাম্প্রতিক চালান</h2>
              <p>সর্বশেষ পোস্ট হওয়া লেনদেন</p>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onNavigate({ tab: "invoices" })}>
              সব দেখুন <Icon name="arrow" size={14} />
            </button>
          </div>
          {recentDocs.length === 0 ? (
            <div className="card-body small muted">এখনো কোনো চালান নেই।</div>
          ) : (
            <div className="mob-rows">
              {recentDocs.map((d) => {
                const dt = isDocType(d.type) ? DOC_TYPES[d.type].short : d.type;
                const icClass =
                  d.status === "void"
                    ? "is-danger"
                    : d.type === "gift"
                      ? "is-warn"
                      : d.type === "return"
                        ? "is-info"
                        : "is-ok";
                const icName = d.type === "gift" ? "gift" : d.type === "dispatch" ? "send" : "file";
                return (
                  <button
                    key={d.id}
                    type="button"
                    className="mob-row"
                    onClick={() => onNavigate({ tab: "invoices", docId: d.id })}
                  >
                    <span className={`mob-row-ic ${icClass}`}>
                      <Icon name={icName} size={17} />
                    </span>
                    <div className="mob-row-main">
                      <div className="mob-row-title">
                        <span className="mono">{d.doc_no}</span>
                        <span className="muted" style={{ fontWeight: 400 }}> · {dt}</span>
                        {d.status === "void" && <span style={{ color: "var(--danger)", marginLeft: 6, fontSize: 12 }}>বাতিল</span>}
                      </div>
                      <div className="mob-row-meta">
                        {d.party ?? "—"} · {date(d.doc_date)} · {num(d.copies)} কপি
                      </div>
                    </div>
                    <div className="mob-row-end" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <div>
                        <b>{d.amount ? tk(d.amount) : "—"}</b>
                        {d.due !== null && d.due > 0 && (
                          <div className="small" style={{ color: "var(--danger)" }}>বাকি {tk(d.due)}</div>
                        )}
                      </div>
                      <Icon name="chevron" size={15} className="muted" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {lowBooks.length > 0 && (
          <section className="card">
            <div className="card-head">
              <div>
                <h2>রি-অর্ডার সতর্কতা</h2>
                <p>স্টক নির্ধারিত লেভেলে বা নিচে নেমেছে</p>
              </div>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => onNavigate({ tab: "books" })}>
                সব বই <Icon name="arrow" size={14} />
              </button>
            </div>
            <div className="mob-rows">
              {lowBooks.map((b) => (
                <button key={b.id} type="button" className="mob-row" onClick={() => onNavigate({ tab: "books" })}>
                  <span className={`mob-row-ic ${b.stock <= 0 ? "is-danger" : "is-warn"}`}>
                    <Icon name="book" size={17} />
                  </span>
                  <div className="mob-row-main">
                    <div className="mob-row-title">{b.title}</div>
                    <div className="mob-row-meta">{b.author} · রি-অর্ডার {num(b.reorder_level)}</div>
                  </div>
                  <div className="mob-row-end">
                    <b style={{ color: b.stock <= 0 ? "var(--danger)" : "var(--warn)", fontSize: 15 }}>
                      {num(b.stock)} কপি
                    </b>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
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

  const totalCopies = books.reduce((a, b) => a + b.stock, 0);

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="mob-hero">
        <div>
          <h1>বই ও স্টক</h1>
          <p>{num(books.length)}টি টাইটেল · {num(totalCopies)} কপি মজুদ</p>
        </div>
      </div>

      {err && <div className="alert alert-error" style={{ marginBottom: 0 }}>{err}</div>}

      <section className="card">
        <div className="toolbar">
          <div className="grow input-icon">
            <Icon name="search" size={16} />
            <input
              className="input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="বইয়ের নাম, লেখক বা ISBN খুঁজুন"
            />
          </div>
          <select className="select" value={locationId} onChange={(e) => setLocationId(e.target.value)} style={{ flex: "1 1 180px" }}>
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

        {loading ? (
          <div className="card-body muted">বই খোঁজা হচ্ছে...</div>
        ) : books.length === 0 ? (
          <div className="empty">
            <div className="ic"><Icon name="book" size={20} /></div>
            <b>কোনো বই পাওয়া যায়নি</b>
            <p className="small muted">খোঁজার শব্দ বা লোকেশন বদলে চেষ্টা করুন।</p>
          </div>
        ) : (
          <div className="mob-rows">
            {books.map((b) => {
              const icClass =
                b.stock <= 0
                  ? "is-danger"
                  : b.reorder_level > 0 && b.stock <= b.reorder_level
                    ? "is-warn"
                    : "is-ok";
              return (
                <button key={b.id} type="button" className="mob-row" onClick={() => openBook(b.id)}>
                  <span className={`mob-row-ic ${icClass}`}>
                    <Icon name="book" size={17} />
                  </span>
                  <div className="mob-row-main">
                  <div className="mob-row-title">
                    {b.title}
                    {!b.active && <span className="muted small" style={{ marginLeft: 6 }}>· আর্কাইভ</span>}
                  </div>
                  <div className="mob-row-meta">
                    {b.author}{b.isbn ? ` · ${b.isbn}` : ""}
                  </div>
                  <div className="mob-row-meta">
                    মুদ্রিত {price(b.mrp)} · পাইকারী {price(b.wholesale_rate)} · খুচরা {price(b.sale_rate)}
                  </div>
                </div>
                <div className="mob-row-end" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 16.5,
                        color: b.stock <= 0 ? "var(--danger)" : b.reorder_level > 0 && b.stock <= b.reorder_level ? "var(--warn)" : undefined,
                      }}
                    >
                      {num(b.stock)}
                    </div>
                    <div className="small muted">কপি</div>
                  </div>
                  <Icon name="chevron" size={15} className="muted" />
                </div>
              </button>
              );
            })}
          </div>
        )}
      </section>

      {detail && (
        <div className="mob-sheet" onClick={() => setDetail(null)}>
          <div className="mob-sheet-box" onClick={(e) => e.stopPropagation()}>
            <div className="mob-handle" aria-hidden="true" />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
              <div>
                <h2>{detail.title}</h2>
                <p className="small muted">{detail.author}{detail.translator ? ` · ${detail.translator}` : ""}</p>
              </div>
              <button type="button" className="mob-hit" style={{ color: "var(--text)" }} onClick={() => setDetail(null)} aria-label="বন্ধ করুন">
                <Icon name="x" size={18} />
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
            <h3 style={{ marginTop: 18, marginBottom: 8 }}>লোকেশনভিত্তিক মজুদ</h3>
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

  function renderPartySheet() {
    if (!editing) return null;
    return (
      <div className="mob-sheet" onClick={() => setEditing(null)}>
        <form className="mob-sheet-box stack" style={{ gap: 12 }} onClick={(e) => e.stopPropagation()} onSubmit={saveParty}>
          <div className="mob-handle" aria-hidden="true" />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2>{editing.id ? "পার্টি এডিট" : "নতুন পার্টি"}</h2>
            <button type="button" className="mob-hit" style={{ color: "var(--text)" }} onClick={() => setEditing(null)} aria-label="বন্ধ করুন">
              <Icon name="x" size={18} />
            </button>
          </div>
          {err && <div className="alert alert-error" style={{ marginBottom: 0 }}>{err}</div>}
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
          <div style={{ display: "grid", gridTemplateColumns: "1fr 120px", gap: 10 }}>
            <div className="field">
              <label>মোবাইল নম্বর</label>
              <input className="input" value={editing.phone ?? ""} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} placeholder="017..." />
            </div>
            <div className="field">
              <label>ডিফল্ট ছাড় %</label>
              <input className="input num" type="number" min={0} max={100} step="0.01" value={editing.default_discount ?? 0} onChange={(e) => setEditing({ ...editing, default_discount: Number(e.target.value) })} />
            </div>
          </div>
          <div className="field">
            <label>ঠিকানা</label>
            <input className="input" value={editing.address ?? ""} onChange={(e) => setEditing({ ...editing, address: e.target.value })} />
          </div>
          <button type="submit" className="btn btn-primary btn-block" style={{ minHeight: 44 }} disabled={saving}>
            {saving ? "সেভ হচ্ছে..." : "সেভ করুন"}
          </button>
        </form>
      </div>
    );
  }

  if (selected) {
    return (
      <div className="stack" style={{ gap: 14 }}>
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
          <p className="small muted">
            {kinds[selected.kind] ?? selected.kind}
            {selected.phone ? ` · ${selected.phone}` : ""}
            {selected.default_discount > 0 ? ` · ${selected.default_discount}% ছাড়` : ""}
          </p>
          {selected.address && <p className="small muted" style={{ marginTop: 4 }}>{selected.address}</p>}
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="muted small">বর্তমান {balanceLabel(selected.balance)}</span>
            <b style={{ fontSize: 22, fontVariantNumeric: "tabular-nums", color: selected.balance > 0 ? "var(--warn)" : selected.balance < 0 ? "var(--info)" : undefined }}>
              {tk(Math.abs(selected.balance))}
            </b>
          </div>
          <div className="actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={() => onNavigate({ tab: "pos", partyId: selected.id, type: "dispatch" })}>
              <Icon name="send" size={15} />নতুন বিক্রয়
            </button>
            <button type="button" className="btn" style={{ flex: 1 }} onClick={() => onNavigate({ tab: "payments", partyId: selected.id, dir: selected.balance < 0 ? "out" : "in" })}>
              <Icon name="wallet" size={15} />{selected.balance < 0 ? "পরিশোধ" : "টাকা আদায়"}
            </button>
          </div>
        </section>

        {selected.dues.length > 0 && (
          <section className="card">
            <div className="card-head">
              <div>
                <h2>বাকি চালান</h2>
                <p>{num(selected.dues.length)}টি অপরিশোধিত চালান</p>
              </div>
            </div>
            <div className="mob-rows">
              {selected.dues.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="mob-row"
                  onClick={() => onNavigate({ tab: "invoices", docId: d.id })}
                >
                  <div className="mob-row-main">
                    <div className="mob-row-title mono">{d.doc_no}</div>
                    <div className="mob-row-meta">{date(d.doc_date)} · মোট {tk(d.total)}</div>
                  </div>
                  <div className="mob-row-end" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <b style={{ color: "var(--danger)" }}>বাকি {tk(d.due)}</b>
                    <Icon name="chevron" size={15} className="muted" />
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="card">
          <div className="card-head">
            <div>
              <h2>খতিয়ান / লেজার</h2>
              <p>সর্বশেষ ১০০ লেনদেন</p>
            </div>
          </div>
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

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="mob-hero">
        <div>
          <h1>পার্টি ও হিসাব</h1>
          <p>{num(parties.length)}টি পার্টি</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing({ kind: "individual", default_discount: 0 })}>
          <Icon name="plus" size={15} />নতুন পার্টি
        </button>
      </div>

      {err && <div className="alert alert-error" style={{ marginBottom: 0 }}>{err}</div>}

      <section className="card">
        <div className="toolbar">
          <div className="grow input-icon">
            <Icon name="search" size={16} />
            <input
              className="input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="নাম বা মোবাইল নম্বর (যেমন ০১৭...)"
            />
          </div>
          <select className="select" value={kind} onChange={(e) => setKind(e.target.value)} style={{ flex: "1 1 160px" }}>
            <option value="">সব ধরন</option>
            {Object.entries(kinds).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="card-body muted">লোড হচ্ছে...</div>
        ) : parties.length === 0 ? (
          <div className="empty">
            <div className="ic"><Icon name="users" size={20} /></div>
            <b>কোনো পার্টি পাওয়া যায়নি</b>
          </div>
        ) : (
          <div className="mob-rows">
            {parties.map((p) => {
              const icClass = p.balance > 0 ? "is-warn" : p.balance < 0 ? "is-info" : "";
              return (
                <button key={p.id} type="button" className="mob-row" onClick={() => openParty(p.id)}>
                  <span className={`mob-row-ic ${icClass}`}>
                    <Icon name="users" size={17} />
                  </span>
                  <div className="mob-row-main">
                  <div className="mob-row-title">{p.name}</div>
                  <div className="mob-row-meta">
                    {kinds[p.kind] ?? p.kind}
                    {p.phone ? ` · ${p.phone}` : ""}
                  </div>
                </div>
                <div className="mob-row-end" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  {Math.abs(p.balance) < 0.005 ? (
                    <span className="small muted">—</span>
                  ) : (
                    <div style={{ color: p.balance > 0 ? "var(--warn)" : "var(--info)", fontWeight: 700, fontSize: 14 }}>
                      {balanceLabel(p.balance)} {tk(Math.abs(p.balance))}
                    </div>
                  )}
                  <Icon name="chevron" size={15} className="muted" />
                </div>
              </button>
              );
            })}
          </div>
        )}
      </section>

      {editing && renderPartySheet()}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { DOC_TYPES, PAY_METHODS, balanceLabel } from "@/lib/constants";
import { date, isoDate, num, price, tk } from "@/lib/format";
import type {
  ApiClient,
  ApiUser,
  BookItem,
  DocumentDetail,
  DocumentSummary,
  LocationItem,
  OrgInfo,
  PartyItem,
  PricingLine,
} from "./api";
import type { NavTarget } from "./ScreensPrimary";

type CartLine = {
  book_id: number;
  title: string;
  stock: number;
  qty: string;
  unit_price: number;
  discount_pct: string;
  sale_price: string;
  own: boolean;
  editedField?: "disc" | "sale";
};

type ChargeRow = {
  key: number;
  kind: "charge" | "discount";
  label: string;
  amount: string;
};

export function POSScreen({
  api,
  initialType = "dispatch",
  initialPartyId,
  onCreated,
}: {
  api: ApiClient;
  initialType?: "dispatch" | "gift";
  initialPartyId?: number;
  onCreated: (doc: DocumentDetail) => void;
}) {
  const [docType, setDocType] = useState<"dispatch" | "gift">(initialType);
  const [parties, setParties] = useState<PartyItem[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [partyId, setPartyId] = useState<number>(initialPartyId ?? 0);
  const [locationId, setLocationId] = useState<number>(0);
  const [docDate, setDocDate] = useState(isoDate());
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  const [bookQuery, setBookQuery] = useState("");
  const [bookResults, setBookResults] = useState<BookItem[]>([]);
  const [lines, setLines] = useState<CartLine[]>([]);

  const [charges, setCharges] = useState<ChargeRow[]>([]);
  const [payMode, setPayMode] = useState<"credit" | "partial">("credit");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");

  const [err, setErr] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setDocType(initialType);
  }, [initialType]);

  useEffect(() => {
    if (initialPartyId) setPartyId(initialPartyId);
  }, [initialPartyId]);

  useEffect(() => {
    Promise.all([
      api.get<PartyItem[]>("/parties"),
      api.get<LocationItem[]>("/locations"),
    ])
      .then(([p, l]) => {
        setParties(p);
        setLocations(l);
        if (l.length > 0) setLocationId((prev) => prev || l[0].id);
      })
      .catch((e) => setErr((e as Error).message));
  }, [api]);

  // লোকেশন বা খোঁজার শব্দ বদলালে বই তালিকা রিফ্রেশ
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams();
        if (bookQuery.trim()) qs.set("q", bookQuery.trim());
        if (locationId) qs.set("location", String(locationId));
        const res = await api.get<BookItem[]>(`/books?${qs.toString()}`);
        if (live) setBookResults(res.slice(0, 12));
      } catch {
        // ignore search transient error
      }
    }, 180);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [api, bookQuery, locationId]);

  // পার্টি বা চালানের ধরন বদলালে সার্ভারের /pricing থেকে দাম আনা
  const refreshPricing = async (targetType: "dispatch" | "gift", pid: number, currentLines: CartLine[]) => {
    if (currentLines.length === 0) return;
    const qs = new URLSearchParams({
      type: targetType,
      book_ids: currentLines.map((l) => l.book_id).join(","),
    });
    if (pid) qs.set("party_id", String(pid));
    try {
      const prices = await api.get<PricingLine[]>(`/pricing?${qs.toString()}`);
      const pMap = new Map(prices.map((p) => [p.book_id, p]));
      setLines((prev) =>
        prev.map((l) => {
          const p = pMap.get(l.book_id);
          if (!p) return l;
          return {
            ...l,
            unit_price: p.unit_price,
            discount_pct: String(p.discount_pct),
            sale_price: String(p.sale_price),
            own: p.own,
            editedField: undefined,
          };
        }),
      );
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const handlePartyChange = (pid: number) => {
    setPartyId(pid);
    refreshPricing(docType, pid, lines);
  };

  const handleTypeChange = (t: "dispatch" | "gift") => {
    setDocType(t);
    refreshPricing(t, partyId, lines);
  };

  const addBook = async (b: BookItem) => {
    setErr("");
    if (lines.some((l) => l.book_id === b.id)) {
      setLines((prev) =>
        prev.map((l) => (l.book_id === b.id ? { ...l, qty: String((Number(l.qty) || 0) + 1) } : l)),
      );
      return;
    }
    try {
      const qs = new URLSearchParams({ type: docType, book_ids: String(b.id) });
      if (partyId) qs.set("party_id", String(partyId));
      const res = await api.get<PricingLine[]>(`/pricing?${qs.toString()}`);
      const p = res[0] ?? { book_id: b.id, unit_price: b.mrp, discount_pct: 0, sale_price: b.sale_rate, own: false };
      setLines((prev) => [
        ...prev,
        {
          book_id: b.id,
          title: b.title,
          stock: b.stock,
          qty: "1",
          unit_price: p.unit_price,
          discount_pct: String(p.discount_pct),
          sale_price: String(p.sale_price),
          own: p.own,
        },
      ]);
      setBookQuery("");
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const updateLine = (bookId: number, patch: Partial<CartLine>) => {
    setLines((prev) => prev.map((l) => (l.book_id === bookId ? { ...l, ...patch } : l)));
  };

  const removeLine = (bookId: number) => {
    setLines((prev) => prev.filter((l) => l.book_id !== bookId));
  };

  const addCharge = (kind: "charge" | "discount") => {
    setCharges((prev) => [
      ...prev,
      { key: Date.now() + Math.random(), kind, label: kind === "discount" ? "বিশেষ ছাড়" : "কুরিয়ার", amount: "" },
    ]);
  };

  const isGift = docType === "gift";
  const lineSum = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.sale_price) || 0), 0);
  const chargeSum = charges.reduce(
    (a, c) => a + (Number(c.amount) || 0) * (c.kind === "discount" ? -1 : 1),
    0,
  );
  const previewPayable = Math.round((lineSum + chargeSum) * 100) / 100;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setSubmitting(true);
    try {
      const payload = {
        type: docType,
        party_id: partyId || null,
        from_location_id: locationId || null,
        doc_date: docDate,
        reference: reference.trim() || null,
        note: note.trim() || null,
        lines: lines.map((l) => {
          const base: Record<string, unknown> = {
            book_id: l.book_id,
            qty: Math.trunc(Number(l.qty) || 0),
          };
          if (!isGift && !l.own) {
            if (l.editedField === "sale") base.sale_price = Number(l.sale_price) || 0;
            else if (l.editedField === "disc") base.discount_pct = Number(l.discount_pct) || 0;
          }
          return base;
        }),
        charges: !isGift
          ? charges
              .filter((c) => Number(c.amount) > 0)
              .map((c) => ({ kind: c.kind, label: c.label.trim(), amount: Number(c.amount) }))
          : [],
        payment:
          !isGift && payMode === "partial" && Number(payAmount) > 0
            ? { amount: Number(payAmount), method: payMethod }
            : null,
      };
      const created = await api.post<DocumentDetail>("/documents", payload);
      onCreated(created);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="stack" style={{ gap: 12 }} onSubmit={submit}>
      <div className="seg">
        <label>
          <input type="radio" name="docType" checked={docType === "dispatch"} onChange={() => handleTypeChange("dispatch")} />
          <span>বিক্রয় চালান</span>
        </label>
        <label>
          <input type="radio" name="docType" checked={docType === "gift"} onChange={() => handleTypeChange("gift")} />
          <span>উপহার / সৌজন্য</span>
        </label>
      </div>

      {err && (
        <div className="alert alert-error" role="alert">
          <Icon name="alert" size={16} />
          <span>{err}</span>
        </div>
      )}

      <section className="card card-body stack" style={{ gap: 12 }}>
        <div className="field">
          <label>{isGift ? "প্রাপক (ঐচ্ছিক)" : "পার্টি / ক্রেতা *"}</label>
          <select className="select" value={partyId} onChange={(e) => handlePartyChange(Number(e.target.value))} required={!isGift}>
            <option value={0}>{isGift ? "— নির্দিষ্ট নয় —" : "পার্টি বেছে নিন"}</option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}{p.phone ? ` (${p.phone})` : ""}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div className="field">
            <label>লোকেশন *</label>
            <select className="select" value={locationId} onChange={(e) => setLocationId(Number(e.target.value))} required>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>তারিখ</label>
            <input className="input" type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} />
          </div>
        </div>
      </section>

      <section className="card card-body stack" style={{ gap: 10 }}>
        <label style={{ fontWeight: 600, fontSize: 13.5 }}>বই যোগ করুন</label>
        <div className="input-icon">
          <Icon name="search" size={16} />
          <input
            className="input"
            value={bookQuery}
            onChange={(e) => setBookQuery(e.target.value)}
            placeholder="বইয়ের নাম, লেখক বা ISBN লিখুন"
          />
        </div>
        {bookQuery.trim() && (
          <div className="mob-list" style={{ maxHeight: 220, overflowY: "auto" }}>
            {bookResults.length === 0 ? (
              <div className="small muted">কোনো বই মেলেনি</div>
            ) : (
              bookResults.map((b) => (
                <button key={b.id} type="button" className="mob-item" onClick={() => addBook(b)}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{b.title}</div>
                    <div className="small muted">{b.author} · MRP {price(b.mrp)}</div>
                  </div>
                  <div className="small" style={{ color: b.stock <= 0 ? "var(--danger)" : "var(--ok)", fontWeight: 600 }}>
                    মজুদ {num(b.stock)}
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {lines.length > 0 && (
          <div className="stack" style={{ gap: 10, marginTop: 6 }}>
            {lines.map((l) => (
              <div key={l.book_id} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 10, background: "var(--surface-2)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{l.title}</div>
                    <div className="small muted">
                      মজুদ: {num(l.stock)} · MRP {price(l.unit_price)}
                      {l.own && <span className="badge tone-move" style={{ marginLeft: 6 }}>উৎপাদকের নিজস্ব বই</span>}
                    </div>
                  </div>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => removeLine(l.book_id)}>
                    <Icon name="x" size={15} />
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: isGift || l.own ? "1fr" : "1fr 1fr 1fr", gap: 8, marginTop: 8 }}>
                  <div className="field">
                    <label>সংখ্যা</label>
                    <input
                      className="input input-sm num"
                      type="number"
                      min={1}
                      value={l.qty}
                      onChange={(e) => updateLine(l.book_id, { qty: e.target.value })}
                    />
                  </div>
                  {!isGift && !l.own && (
                    <>
                      <div className="field">
                        <label>ছাড় %</label>
                        <input
                          className="input input-sm num"
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          value={l.discount_pct}
                          onChange={(e) => {
                            const d = e.target.value;
                            const sale = Math.round(l.unit_price * (1 - (Number(d) || 0) / 100) * 100) / 100;
                            updateLine(l.book_id, { discount_pct: d, sale_price: String(sale), editedField: "disc" });
                          }}
                        />
                      </div>
                      <div className="field">
                        <label>বিক্রয় দর</label>
                        <input
                          className="input input-sm num"
                          type="number"
                          min={0}
                          step="0.01"
                          value={l.sale_price}
                          onChange={(e) => {
                            const sv = e.target.value;
                            const disc = l.unit_price > 0
                              ? Math.round(Math.min(100, Math.max(0, (1 - (Number(sv) || 0) / l.unit_price) * 100)) * 100) / 100
                              : 0;
                            updateLine(l.book_id, { sale_price: sv, discount_pct: String(disc), editedField: "sale" });
                          }}
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {!isGift && (
        <section className="card card-body stack" style={{ gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <b className="small">চার্জ / বিশেষ ছাড়</b>
            <div className="actions">
              <button type="button" className="btn btn-sm" onClick={() => addCharge("charge")}>+ চার্জ</button>
              <button type="button" className="btn btn-sm" onClick={() => addCharge("discount")}>− ছাড়</button>
            </div>
          </div>
          {charges.map((c) => (
            <div key={c.key} style={{ display: "grid", gridTemplateColumns: "1fr 100px auto", gap: 6, alignItems: "center" }}>
              <input
                className="input input-sm"
                value={c.label}
                onChange={(e) => setCharges((cs) => cs.map((x) => (x.key === c.key ? { ...x, label: e.target.value } : x)))}
                placeholder={c.kind === "discount" ? "ছাড়ের নাম" : "চার্জের নাম"}
              />
              <input
                className="input input-sm num"
                type="number"
                min={0}
                step="0.01"
                value={c.amount}
                onChange={(e) => setCharges((cs) => cs.map((x) => (x.key === c.key ? { ...x, amount: e.target.value } : x)))}
                placeholder="৳"
              />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCharges((cs) => cs.filter((x) => x.key !== c.key))}>
                <Icon name="x" size={14} />
              </button>
            </div>
          ))}

          <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 17 }}>
              <span>সম্ভাব্য মোট</span>
              <span>{tk(previewPayable)}</span>
            </div>
          </div>

          <div className="seg">
            <label>
              <input type="radio" name="payMode" checked={payMode === "credit"} onChange={() => setPayMode("credit")} />
              <span>বাকি</span>
            </label>
            <label>
              <input
                type="radio"
                name="payMode"
                checked={payMode === "partial"}
                onChange={() => {
                  setPayMode("partial");
                  if (!payAmount && previewPayable > 0) setPayAmount(String(previewPayable));
                }}
              />
              <span>নগদ / আংশিক</span>
            </label>
          </div>

          {payMode === "partial" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div className="field">
                <label>জমা টাকা (৳)</label>
                <input className="input num" type="number" min={0} step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
              </div>
              <div className="field">
                <label>মাধ্যম</label>
                <select className="select" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                  {Object.entries(PAY_METHODS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="card card-body stack" style={{ gap: 10 }}>
        <div className="field">
          <label>রেফারেন্স</label>
          <input className="input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="অর্ডার নং" />
        </div>
        <div className="field">
          <label>নোট</label>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </section>

      <button type="submit" className="btn btn-primary btn-block" disabled={submitting || lines.length === 0}>
        {submitting ? "সেভ হচ্ছে..." : isGift ? "উপহার চালান সেভ করুন" : "বিক্রয় চালান সেভ করুন"}
      </button>
    </form>
  );
}

export function InvoicesScreen({
  api,
  user,
  org,
  initialDocId,
  initialDetail,
  onNavigate,
}: {
  api: ApiClient;
  user: ApiUser;
  org: OrgInfo | null;
  initialDocId?: number;
  initialDetail?: DocumentDetail | null;
  onNavigate: (t: NavTarget) => void;
}) {
  const [typeFilter, setTypeFilter] = useState("");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<DocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [detail, setDetail] = useState<DocumentDetail | null>(initialDetail ?? null);
  const [shareMsg, setShareMsg] = useState("");
  const [adminAction, setAdminAction] = useState<"void" | "delete" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const loadList = async () => {
    setLoading(true);
    setErr("");
    try {
      const qs = new URLSearchParams({ limit: "40" });
      if (typeFilter) qs.set("type", typeFilter);
      if (q.trim()) qs.set("q", q.trim());
      const res = await api.get<{ items: DocumentSummary[] }>(`/documents?${qs.toString()}`);
      setItems(res.items);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(loadList, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeFilter, q]);

  useEffect(() => {
    if (initialDetail) setDetail(initialDetail);
    else if (initialDocId) {
      api.get<DocumentDetail>(`/documents/${initialDocId}`).then(setDetail).catch((e) => setErr((e as Error).message));
    }
  }, [api, initialDocId, initialDetail]);

  const openDoc = async (id: number) => {
    setErr("");
    setShareMsg("");
    try {
      setDetail(await api.get<DocumentDetail>(`/documents/${id}`));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const shareText = (d: DocumentDetail) => {
    const header = `${org?.name || "আত-তুরাস ফাউন্ডেশন"} — ${d.type_label} (${d.doc_no})`;
    const lines = d.lines.map((l, i) => `${i + 1}. ${l.title} × ${l.qty} = ${price(l.line_total)}`).join("\n");
    return [
      header,
      `তারিখ: ${date(d.doc_date)}`,
      d.party_name ? `পার্টি: ${d.party_name}` : "",
      lines,
      d.totals.payable > 0 ? `প্রদেয়: ${tk(d.totals.payable)}` : "",
      d.totals.due && d.totals.due > 0 ? `এই চালানে বাকি: ${tk(d.totals.due)}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  };

  const doShare = async (d: DocumentDetail) => {
    const text = shareText(d);
    if (navigator.share) {
      try {
        await navigator.share({ title: d.doc_no, text });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setShareMsg("চালানের বিবরণ কপি হয়েছে।");
    } catch {
      setShareMsg("কপি করা যায়নি।");
    }
  };

  const runAdminAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !adminAction) return;
    setBusy(true);
    setErr("");
    try {
      if (adminAction === "void") {
        const updated = await api.post<DocumentDetail>(`/documents/${detail.id}/void`, { reason });
        setDetail(updated);
      } else {
        await api.del(`/documents/${detail.id}?reason=${encodeURIComponent(reason)}`);
        setDetail(null);
      }
      setAdminAction(null);
      setReason("");
      await loadList();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (detail) {
    const waPhone = detail.party_phone ? detail.party_phone.replace(/[^0-9]/g, "") : "";
    const waNum = waPhone.startsWith("01") ? `88${waPhone}` : waPhone;
    const waHref = `https://wa.me/${waNum}?text=${encodeURIComponent(shareText(detail))}`;

    return (
      <div className="stack" style={{ gap: 12 }}>
        <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => setDetail(null)}>
            <Icon name="back" size={15} />চালান তালিকা
          </button>
          <div className="actions">
            <button type="button" className="btn btn-sm" onClick={() => doShare(detail)}>শেয়ার / কপি</button>
            <a className="btn btn-sm btn-wa" href={waHref} target="_blank" rel="noreferrer">WhatsApp</a>
            <button type="button" className="btn btn-sm" onClick={() => window.print()}>প্রিন্ট</button>
          </div>
        </div>
        {shareMsg && <div className="alert alert-ok">{shareMsg}</div>}
        {err && <div className="alert alert-error">{err}</div>}

        <article className="card card-body stack" style={{ gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 17 }}>{org?.name || "আত-তুরাস ফাউন্ডেশন"}</div>
              <div className="small muted">{detail.type_label} · {date(detail.doc_date)}</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="mono" style={{ fontWeight: 700 }}>{detail.doc_no}</div>
              {detail.status === "void" && <span className="badge tone-danger">বাতিল</span>}
            </div>
          </div>

          {detail.status === "void" && detail.void_reason && (
            <div className="alert alert-error" style={{ marginBottom: 0 }}>বাতিলের কারণ: {detail.void_reason}</div>
          )}

          <div style={{ fontSize: 14, borderTop: "1px solid var(--border)", paddingTop: 10 }}>
            {detail.party_name && <div>পার্টি: <b>{detail.party_name}</b> {detail.party_phone ? `(${detail.party_phone})` : ""}</div>}
            {detail.from_location && <div className="small muted">থেকে: {detail.from_location}</div>}
            {detail.to_location && <div className="small muted">যেখানে: {detail.to_location}</div>}
            {detail.reference && <div className="small muted">রেফারেন্স: {detail.reference}</div>}
          </div>

          <div className="table-wrap">
            <table>
              <thead><tr><th>বই</th><th className="num">কপি</th><th className="num">দর</th><th className="num">মোট</th></tr></thead>
              <tbody>
                {detail.lines.map((l, i) => (
                  <tr key={i}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{l.title}</div>
                      <div className="small muted">MRP {price(l.unit_price)}{l.discount_pct ? ` · ${l.discount_pct}% ছাড়` : ""}</div>
                    </td>
                    <td className="num">{num(l.qty)}</td>
                    <td className="num">{price(l.sale_price)}</td>
                    <td className="num"><b>{price(l.line_total)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="invoice-sum" style={{ width: "100%" }}>
            {detail.charges.map((c, i) => (
              <div key={i}><span>{c.label}</span><span>{c.signed_amount < 0 ? "−" : "+"}{price(c.amount)}</span></div>
            ))}
            {detail.totals.payable > 0 && (
              <div className="grand"><span>প্রদেয় মোট</span><span>{price(detail.totals.payable)}</span></div>
            )}
            {detail.type === "return" && detail.totals.paid_here > 0 && (
              <div><span>নগদ ফেরত</span><span>−{price(detail.totals.paid_here)}</span></div>
            )}
            {detail.type !== "return" && detail.payments.filter((p) => p.with_doc !== false).map((p) => (
              <div key={p.id}><span>চালানের সাথে {p.method_label}</span><span>−{price(p.amount)}</span></div>
            ))}
            {detail.type !== "return" && detail.payments.filter((p) => p.with_doc === false).map((p) => (
              <div key={p.id}>
                <span>{detail.type === "dispatch" ? "আদায়" : "পরিশোধ"} <span className="mono small">{p.pay_no}</span> <span className="small muted">· {date(p.pay_date)}</span></span>
                <span>−{price(p.amount + p.waiver)}</span>
              </div>
            ))}
            {detail.type !== "return" && (detail.totals.other_settled ?? 0) > 0.004 && (
              <div>
                <span>
                  পরবর্তী {detail.type === "dispatch" ? "আদায়" : "পরিশোধ"} থেকে সমন্বয়
                  {(detail.later_receipts ?? []).length > 0 && (
                    <span className="small muted" style={{ display: "block" }}>
                      {(detail.later_receipts ?? []).map((p) => `${p.pay_no} (${date(p.pay_date)}) ${tk(p.amount)}`).join(" · ")}
                    </span>
                  )}
                </span>
                <span>−{price(detail.totals.other_settled ?? 0)}</span>
              </div>
            )}
            {detail.totals.due !== null && (
              <div><span>এই চালানে বাকি</span><b>{price(detail.totals.due)}</b></div>
            )}
            {detail.party_id && Math.abs(detail.totals.party_balance) > 0.004 && (
              <div className="small muted">
                <span>পার্টির মোট {balanceLabel(detail.totals.party_balance)}</span>
                <span>{price(Math.abs(detail.totals.party_balance))}</span>
              </div>
            )}
            {detail.type === "gift" && (
              <div className="small muted">
                <span>উৎপাদন মূল্য {tk(detail.totals.cost_value)}</span>
                <span>মুদ্রিত মূল্য {tk(detail.totals.gift_mrp_value)}</span>
              </div>
            )}
          </div>

          {detail.party_id && detail.totals.due && detail.totals.due > 0 && (
            <button
              type="button"
              className="btn btn-primary btn-block no-print"
              onClick={() => onNavigate({ tab: "payments", partyId: detail.party_id ?? undefined, dir: detail.type === "receive" ? "out" : "in", docId: detail.id })}
            >
              {detail.type === "receive" ? "এই চালানের বাকি পরিশোধ করুন" : "এই চালানের বাকি আদায় করুন"}
            </button>
          )}
        </article>

        {user.role === "admin" && (
          <div className="card card-body actions no-print">
            {detail.status !== "void" && (
              <button type="button" className="btn btn-sm" onClick={() => setAdminAction("void")}>চালান বাতিল</button>
            )}
            <button type="button" className="btn btn-sm btn-danger" onClick={() => setAdminAction("delete")}>স্থায়ীভাবে মুছুন</button>
          </div>
        )}

        {adminAction && (
          <div className="mob-sheet" onClick={() => setAdminAction(null)}>
            <form className="mob-sheet-box stack" style={{ gap: 12 }} onClick={(e) => e.stopPropagation()} onSubmit={runAdminAction}>
              <h3>{adminAction === "void" ? "চালান বাতিল করুন" : "চালান স্থায়ীভাবে মুছবেন?"}</h3>
              <div className="field">
                <label>কারণ *</label>
                <input className="input" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="কারণ লিখুন" />
              </div>
              <div className="actions" style={{ justifyContent: "flex-end" }}>
                <button type="button" className="btn btn-ghost" onClick={() => setAdminAction(null)}>ফিরুন</button>
                <button type="submit" className="btn btn-danger" disabled={busy}>{busy ? "অপেক্ষা করুন..." : "নিশ্চিত করুন"}</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="card card-body stack" style={{ gap: 10 }}>
        <div className="input-icon">
          <Icon name="search" size={16} />
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="চালান নং, পার্টি বা রেফারেন্স" />
        </div>
        <select className="select" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">সব ধরনের চালান</option>
          {Object.entries(DOC_TYPES).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
      </div>

      {err && <div className="alert alert-error">{err}</div>}

      {loading ? (
        <div className="card card-body muted">লোড হচ্ছে...</div>
      ) : items.length === 0 ? (
        <div className="card card-body muted">কোনো চালান পাওয়া যায়নি।</div>
      ) : (
        <div className="mob-list">
          {items.map((d) => (
            <button key={d.id} type="button" className="mob-item" onClick={() => openDoc(d.id)}>
              <div>
                <div className="mono" style={{ fontWeight: 700 }}>
                  {d.doc_no}
                  {d.status === "void" && <span className="badge tone-danger" style={{ marginLeft: 6 }}>বাতিল</span>}
                </div>
                <div className="small">{d.party ?? "—"}</div>
                <div className="small muted">{date(d.doc_date)} · {num(d.copies)} কপি</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <b>{d.amount ? tk(d.amount) : "—"}</b>
                {d.due !== null && d.due > 0 && <div className="small" style={{ color: "var(--danger)" }}>বাকি {tk(d.due)}</div>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

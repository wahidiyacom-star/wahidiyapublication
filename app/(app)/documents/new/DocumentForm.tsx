"use client";

import Link from "next/link";
import { startTransition, useActionState, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/Icon";
import { createDocument, updateDocument } from "@/lib/actions/documents";
import { DOC_TYPES, type DocType } from "@/lib/constants";
import { num, price, tk } from "@/lib/format";
import type { BookOption } from "@/lib/queries";

type Loc = { id: number; name: string };
type Party = { id: number; name: string; kind: string; default_discount: number };
/** price = মুদ্রিত মূল্য, disc = ছাড় %, sale = বিক্রয় মূল্য (প্রতি কপি)। disc ও sale একে অপরের সাথে মিলে থাকে। */
type Line = { key: number; bookId: number; qty: string; price: string; disc: string; sale: string; producerRate: boolean };

const REF_LABEL: Record<DocType, string> = {
  receive: "প্রেসের বিল নং", dispatch: "পার্টির অর্ডার নং", return: "ফেরত স্লিপ নং", transfer: "রেফারেন্স", adjust: "রেফারেন্স",
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => (Number.isFinite(n) ? String(r2(n)) : "0");
/** ছাড় % থেকে বিক্রয় মূল্য */
const saleFrom = (mrp: string, disc: string) => fmt((Number(mrp) || 0) * (1 - (Number(disc) || 0) / 100));
/** বিক্রয় মূল্য থেকে ছাড় % (মুদ্রিত মূল্যের চেয়ে বেশি হলে ০) */
const discFrom = (mrp: string, sale: string) => {
  const m = Number(mrp) || 0, sv = Number(sale) || 0;
  return m > 0 ? fmt(Math.min(100, Math.max(0, (1 - sv / m) * 100))) : "0";
};

/** এডিটের সময় বিদ্যমান চালানের তথ্য */
export type DocInitial = {
  id: number; doc_no: string; doc_date: string; from_location_id: number | null; to_location_id: number | null;
  party_id: number | null; reference: string | null; note: string | null;
  lines: { book_id: number; qty: number; unit_price: number; discount_pct: number; sale_price: number }[];
  charges: { label: string; amount: number }[];
};

type Charge = { key: number; label: string; amount: string };
const CHARGE_PRESETS = ["কুরিয়ার / পরিবহন খরচ", "প্যাকিং খরচ", "লেবার / কুলি খরচ", "ভ্যাট", "বিশেষ ছাড় (−)", "অন্যান্য"];

/** পার্টির ধরন অনুযায়ী দর: পরিবেশক/বইবিক্রেতা/প্রতিষ্ঠান → পাইকারী, ব্যক্তি/পাঠক → খুচরা */
const WHOLESALE_KINDS = ["distributor", "bookshop", "producer", "press"];

export function DocumentForm({ type, books, locations, parties, stock, initialBook, initialParty = 0, today, initial, nextNo }: {
  type: DocType; books: BookOption[]; locations: Loc[]; parties: Party[];
  stock: { b: number; l: number; q: number }[]; initialBook: number | null; initialParty?: number; today: string;
  /** দেওয়া থাকলে ফর্মটি এডিট মোডে চলে */
  initial?: DocInitial;
  /** নতুন চালানের সম্ভাব্য নম্বর (দেখানোর জন্য) */
  nextNo?: string;
}) {
  const editing = Boolean(initial);
  const [state, run, pending] = useActionState(initial ? updateDocument.bind(null, initial.id) : createDocument, {});
  const bookById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const stockMap = useMemo(() => new Map(stock.map((s) => [`${s.b}:${s.l}`, s.q])), [stock]);
  const priced = type === "receive" || type === "dispatch" || type === "return";
  const needsFrom = type === "dispatch" || type === "transfer";
  const needsTo = type !== "dispatch";
  const needsParty = priced;

  const first = locations[0]?.id ?? 0;
  const [from, setFrom] = useState<number>(initial?.from_location_id ?? first);
  const [to, setTo] = useState<number>(initial?.to_location_id ?? (type === "transfer" ? (locations[1]?.id ?? 0) : first));
  const [partyId, setPartyId] = useState<number>(
    initial ? initial.party_id ?? 0 : parties.some((p) => p.id === initialParty) ? initialParty : 0);
  const [docDate, setDocDate] = useState(initial?.doc_date ?? today);
  const [reference, setReference] = useState(initial?.reference ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const keyRef = useRef(1);

  /**
   * দামের নিয়ম:
   *  - মুদ্রণ গ্রহণ: গুদামজাত মূল্য, ছাড় নেই
   *  - বইয়ের নিজের উৎপাদক নিলে বা ফেরত দিলে: গুদামজাত মূল্য, ছাড় নেই ("উৎপাদক মূল্য")
   *  - অন্য সবাই: মুদ্রিত মূল্য, পার্টির ডিফল্ট ছাড়
   */
  const pricing = (bookId: number, pid: number) => {
    const b = bookById.get(bookId);
    if (!b) return { price: "0", disc: "0", sale: "0", producerRate: false };
    if (type === "receive") {
      const rate = String(b.stock_price || b.cost);
      return { price: rate, disc: "0", sale: rate, producerRate: false };
    }
    if (b.producer_id && b.producer_id === pid) {
      // উৎপাদক নিজে: বিক্রয় মূল্য = গুদামজাত মূল্য, ছাড় % নিজে থেকে হিসাব
      const sale = String(b.stock_price);
      return { price: String(b.mrp), disc: discFrom(String(b.mrp), sale), sale, producerRate: true };
    }
    const party = parties.find((p) => p.id === pid);
    // পার্টির জন্য আলাদা ছাড় ঠিক করা থাকলে সেটাই আগে
    if (party && party.default_discount > 0) {
      const d = String(party.default_discount);
      return { price: String(b.mrp), disc: d, sale: saleFrom(String(b.mrp), d), producerRate: false };
    }
    // পাইকারী (পরিবেশক/বইবিক্রেতা) বা খুচরা (ব্যক্তি/পাঠক) দর
    const rate = party && WHOLESALE_KINDS.includes(party.kind) ? b.wholesale_rate : b.sale_rate;
    const sale = String(rate > 0 ? rate : b.mrp);
    return { price: String(b.mrp), disc: discFrom(String(b.mrp), sale), sale, producerRate: false };
  };
  const newLine = (bookId: number): Line => ({ key: keyRef.current++, bookId, qty: "", ...pricing(bookId, partyId) });
  const [lines, setLines] = useState<Line[]>(() => {
    if (initial) {
      return initial.lines.map((l) => ({
        key: keyRef.current++, bookId: l.book_id, qty: String(l.qty), price: String(l.unit_price),
        disc: String(l.discount_pct), sale: String(l.sale_price), producerRate: false,
      }));
    }
    return initialBook && bookById.has(initialBook) ? [newLine(initialBook)] : [];
  });

  const chargeKey = useRef(1);
  const [charges, setCharges] = useState<Charge[]>(() =>
    (initial?.charges ?? []).map((c) => ({ key: chargeKey.current++, label: c.label, amount: String(c.amount) })));
  const chargesTotal = charges.reduce((a, c) => a + (Number(c.amount) || 0), 0);
  const badCharge = charges.some((c) => Number(c.amount) && !c.label.trim());
  const updateCharge = (key: number, patch: Partial<Charge>) => setCharges((cs) => cs.map((c) => (c.key === key ? { ...c, ...patch } : c)));

  const outLoc = type === "adjust" ? to : from;
  const checkOut = type === "dispatch" || type === "transfer" || type === "adjust";
  const have = (bookId: number, loc: number) => stockMap.get(`${bookId}:${loc}`) ?? 0;
  const needByBook = new Map<number, number>();
  for (const l of lines) {
    const q = Number(l.qty) || 0;
    const out = type === "adjust" ? -q : q;
    needByBook.set(l.bookId, (needByBook.get(l.bookId) ?? 0) + out);
  }
  const short = (bookId: number) => checkOut && (needByBook.get(bookId) ?? 0) > 0 && (needByBook.get(bookId) ?? 0) > have(bookId, outLoc);

  const totals = lines.reduce(
    (a, l) => {
      const q = Math.abs(Number(l.qty) || 0);
      a.copies += q;
      a.gross += q * (Number(l.price) || 0);
      a.net += q * (Number(l.sale) || 0);
      return a;
    },
    { copies: 0, gross: 0, net: 0 },
  );

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  function addBook(id: number) {
    const existing = lines.find((l) => l.bookId === id);
    if (existing) {
      document.getElementById(`qty-${existing.key}`)?.focus();
      return;
    }
    const line = newLine(id);
    setLines((ls) => [...ls, line]);
    setTimeout(() => document.getElementById(`qty-${line.key}`)?.focus(), 0);
  }
  function choosePartyId(id: number) {
    setPartyId(id);
    if (type !== "receive") setLines((ls) => ls.map((l) => ({ ...l, ...pricing(l.bookId, id) })));
  }

  const invalidLine = lines.some((l) => !(Number(l.qty) > 0 || (type === "adjust" && Number(l.qty) < 0)));
  const anyShort = lines.some((l) => short(l.bookId));
  const sameLoc = type === "transfer" && from === to;
  const missing = lines.length === 0 || badCharge || invalidLine || anyShort || sameLoc || (needsParty && !partyId) ||
    (needsFrom && !from) || (needsTo && !to);

  function submit() {
    const payload = {
      type, doc_date: docDate, reference, note,
      from_location_id: needsFrom ? from : null,
      to_location_id: needsTo ? to : null,
      party_id: needsParty ? partyId : null,
      lines: lines.map((l) => ({
        book_id: l.bookId, qty: Math.trunc(Number(l.qty)),
        unit_price: priced ? Number(l.price) || 0 : 0,
        discount_pct: priced ? Number(l.disc) || 0 : 0,
        sale_price: priced ? Number(l.sale) || 0 : 0,
      })),
      charges: priced ? charges.filter((c) => Number(c.amount)).map((c) => ({ label: c.label.trim(), amount: Number(c.amount) })) : [],
    };
    const fd = new FormData();
    fd.set("payload", JSON.stringify(payload));
    startTransition(() => run(fd));
  }

  const partyLabel = type === "receive" ? "উৎপাদক / প্রেস" : type === "return" ? "যার কাছ থেকে ফেরত" : "ক্রেতা / বইবিক্রেতা / উৎপাদক";
  const supplierKinds = ["producer", "press"];
  const partyChoices = type === "receive"
    ? [...parties.filter((p) => supplierKinds.includes(p.kind)), ...parties.filter((p) => !supplierKinds.includes(p.kind))]
    : [...parties.filter((p) => p.kind !== "press"), ...parties.filter((p) => p.kind === "press")];
  const producerLines = lines.filter((l) => l.producerRate).length;

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!missing) submit(); }}>
      {state.error && <div className="alert alert-error" role="alert"><Icon name="alert" size={17} /><span>{state.error}</span></div>}
      <div className="grid-main">
        <div className="stack">
          <section className="card">
            <div className="card-head"><div><h2>চালানের তথ্য</h2><p>{DOC_TYPES[type].help}</p></div></div>
            <div className="card-body form-grid">
              {needsParty && (
                <div className="field col-6">
                  <label htmlFor="party">{partyLabel}<span className="req">*</span></label>
                  <select className="select" id="party" value={partyId} onChange={(e) => choosePartyId(Number(e.target.value))} required>
                    <option value={0}>বেছে নিন…</option>
                    {partyChoices.map((p) => <option key={p.id} value={p.id}>{p.name}{p.kind === "producer" ? " · উৎপাদক" : p.default_discount ? ` (${p.default_discount}% ছাড়)` : ""}</option>)}
                  </select>
                  {parties.length === 0 && <p className="hint">কোনো পার্টি নেই — <Link className="link" href="/parties/new">যোগ করুন</Link></p>}
                  {type !== "receive" && partyId > 0 && (() => {
                    const pp = parties.find((x) => x.id === partyId);
                    const kind = !pp ? "" : pp.default_discount > 0 ? `পার্টির নিজস্ব ছাড় ${pp.default_discount}%`
                      : WHOLESALE_KINDS.includes(pp.kind) ? "পাইকারী দর" : "খুচরা দর";
                    return <p className="hint">দর: <b>{kind}</b>{producerLines > 0 ? " (উৎপাদকের নিজের বই গুদামজাত মূল্যে)" : ""}। পার্টি বদলালে সব লাইনের দাম আবার বসে।</p>;
                  })()}
                </div>
              )}
              {needsFrom && (
                <div className="field col-6">
                  <label htmlFor="from">যে লোকেশন থেকে<span className="req">*</span></label>
                  <select className="select" id="from" value={from} onChange={(e) => setFrom(Number(e.target.value))}>
                    {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </div>
              )}
              {needsTo && (
                <div className="field col-6">
                  <label htmlFor="to">{type === "transfer" ? "যে লোকেশনে যাবে" : type === "adjust" ? "লোকেশন" : "যে লোকেশনে উঠবে"}<span className="req">*</span></label>
                  <select className="select" id="to" value={to} onChange={(e) => setTo(Number(e.target.value))}>
                    {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                  {sameLoc && <p className="hint" style={{ color: "var(--danger)" }}>দুটি আলাদা লোকেশন বেছে নিন</p>}
                </div>
              )}
              <div className="field col-4">
                <label htmlFor="docno">চালান নং</label>
                <input className="input mono" id="docno" value={initial?.doc_no ?? nextNo ?? ""} readOnly tabIndex={-1}
                  style={{ background: "var(--surface-2)", color: "var(--text-2)" }} aria-describedby="docno-hint" />
                <p className="hint" id="docno-hint">{initial ? "নম্বর বদলায় না" : "সেভ করলে নিজে থেকে বসবে"}</p>
              </div>
              <div className="field col-4">
                <label htmlFor="date">তারিখ<span className="req">*</span></label>
                <input className="input" id="date" type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} required />
              </div>
              <div className="field col-4">
                <label htmlFor="ref">{REF_LABEL[type]} <span className="muted small">(ঐচ্ছিক)</span></label>
                <input className="input" id="ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} />
                <p className="hint">অন্য পক্ষের কাগজের নম্বর, থাকলে</p>
              </div>
              <div className="field col-12">
                <label htmlFor="note">{type === "adjust" ? "সমন্বয়ের কারণ" : "নোট"}</label>
                <input className="input" id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300}
                  placeholder={type === "adjust" ? "যেমন: বার্ষিক গণনা, পানিতে নষ্ট ২ কপি" : type === "dispatch" ? "যেমন: কুরিয়ারে পাঠানো, পরিবহন খরচ ক্রেতার" : ""} />
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div><h2>বই</h2><p>নাম, লেখক বা ISBN লিখে খুঁজুন — বারকোড স্ক্যানারও চলবে</p></div>
            </div>
            <div className="card-body" style={{ paddingBottom: 8 }}>
              <BookPicker books={books} onPick={addBook} />
            </div>
            {lines.length === 0 ? (
              <div className="empty" style={{ paddingTop: 20 }}><b>এখনো কোনো বই যোগ হয়নি</b>উপরের ঘরে বই খুঁজে যোগ করুন।</div>
            ) : (
              <div className="table-wrap">
                <table className="lines">
                  <thead>
                    <tr>
                      <th>বই</th>
                      <th className="num">{type === "adjust" ? "পরিমাণ (+/−)" : "সংখ্যা"}</th>
                      {type === "receive" && <><th className="num">প্রতি কপি দর</th><th className="num">মোট মূল্য</th></>}
                      {priced && type !== "receive" && <><th className="num">মুদ্রিত মূল্য</th><th className="num">ছাড় %</th><th className="num">বিক্রয় মূল্য</th><th className="num">মোট মূল্য</th></>}
                      <th aria-label="সরান" />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => {
                      const b = bookById.get(l.bookId);
                      const avail = have(l.bookId, checkOut ? outLoc : to);
                      const bad = short(l.bookId);
                      return (
                        <tr key={l.key}>
                          <td>
                            <div className="title">
                              {b?.title}
                              {l.producerRate && <span className="badge plain tone-move" style={{ marginLeft: 8 }} title="বইটির উৎপাদক নিজে নিচ্ছেন — গুদামজাত মূল্য">উৎপাদক মূল্য</span>}
                            </div>
                            <div className={`avail ${bad ? "bad" : ""}`}>
                              {b?.author} · {checkOut ? "মজুদ" : "এখন আছে"} {num(avail)}{bad ? " — যথেষ্ট নেই" : ""}
                            </div>
                          </td>
                          <td className="num">
                            <input id={`qty-${l.key}`} className="input input-sm w-qty num" type="number" step={1}
                              min={type === "adjust" ? undefined : 1} value={l.qty} aria-label="সংখ্যা"
                              onChange={(e) => update(l.key, { qty: e.target.value })} />
                          </td>
                          {priced && (
                            <>
                              {type === "receive" ? (
                                <td className="num"><input className="input input-sm w-price num" type="number" min={0} step="0.01" value={l.price} aria-label="প্রতি কপি দর"
                                  onChange={(e) => update(l.key, { price: e.target.value, sale: e.target.value })} /></td>
                              ) : (
                                <>
                                  <td className="num"><input className="input input-sm w-price num" type="number" min={0} step="0.01" value={l.price} aria-label="মুদ্রিত মূল্য"
                                    onChange={(e) => update(l.key, { price: e.target.value, sale: saleFrom(e.target.value, l.disc) })} /></td>
                                  <td className="num"><input className="input input-sm w-disc num" type="number" min={0} max={100} step="any" value={l.disc} aria-label="ছাড় %"
                                    onChange={(e) => update(l.key, { disc: e.target.value, sale: saleFrom(l.price, e.target.value), producerRate: false })} /></td>
                                  <td className="num"><input className="input input-sm w-price num" type="number" min={0} step="0.01" value={l.sale} aria-label="বিক্রয় মূল্য"
                                    onChange={(e) => update(l.key, { sale: e.target.value, disc: discFrom(l.price, e.target.value), producerRate: false })} /></td>
                                </>
                              )}
                              <td className="num"><b>{tk((Math.abs(Number(l.qty)) || 0) * (Number(l.sale) || 0))}</b></td>
                            </>
                          )}
                          <td className="num">
                            <button type="button" className="btn btn-ghost btn-sm" aria-label="লাইন সরান" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                              <Icon name="x" size={16} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {priced && (
            <section className="card">
              <div className="card-head">
                <div><h2>অতিরিক্ত চার্জ</h2><p>কুরিয়ার, প্যাকিং, লেবার ইত্যাদি — বাদ দিতে চাইলে পরিমাণ ঋণাত্মক (−) লিখুন</p></div>
                <button type="button" className="btn btn-sm" onClick={() => setCharges((cs) => [...cs, { key: chargeKey.current++, label: "", amount: "" }])}>
                  <Icon name="plus" size={14} />চার্জ যোগ করুন
                </button>
              </div>
              {charges.length > 0 && (
                <div className="card-body stack" style={{ gap: 10 }}>
                  <datalist id="charge-presets">{CHARGE_PRESETS.map((c) => <option key={c} value={c} />)}</datalist>
                  {charges.map((c) => (
                    <div key={c.key} className="charge-row">
                      <input className="input" list="charge-presets" placeholder="চার্জের নাম" aria-label="চার্জের নাম" value={c.label}
                        onChange={(e) => updateCharge(c.key, { label: e.target.value })} />
                      <input className="input num" type="number" step="0.01" placeholder="৳" aria-label="পরিমাণ" value={c.amount}
                        onChange={(e) => updateCharge(c.key, { amount: e.target.value })} />
                      <button type="button" className="btn btn-ghost btn-sm" aria-label="চার্জ সরান" onClick={() => setCharges((cs) => cs.filter((x) => x.key !== c.key))}>
                        <Icon name="x" size={16} />
                      </button>
                    </div>
                  ))}
                  {badCharge && <p className="hint" style={{ color: "var(--danger)" }}>প্রতিটি চার্জের নাম লিখুন।</p>}
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="sticky-side">
          <section className="card">
            <div className="card-head"><h2>সারাংশ</h2></div>
            <div className="card-body">
              <div className="totals">
                <div><span className="muted">টাইটেল</span><span>{num(lines.length)}</span></div>
                <div><span className="muted">মোট কপি</span><span>{num(totals.copies)}</span></div>
                {priced && (
                  <>
                    <div><span className="muted">{type === "receive" ? "মোট মূল্য" : "মুদ্রিত মূল্যে মোট"}</span><span>{price(totals.gross)}</span></div>
                    <div><span className="muted">ছাড়</span><span>− {price(totals.gross - totals.net)}</span></div>
                    {charges.filter((c) => Number(c.amount)).map((c) => (
                      <div key={c.key}><span className="muted">{c.label || "চার্জ"}</span><span>{Number(c.amount) < 0 ? "− " : "+ "}{price(Math.abs(Number(c.amount)))}</span></div>
                    ))}
                    <div className="grand"><span>{type === "receive" ? "মোট খরচ" : "প্রদেয়"}</span><span>{tk(totals.net + chargesTotal)}</span></div>
                  </>
                )}
              </div>
            </div>
            <div className="card-foot stack" style={{ gap: 8 }}>
              {anyShort && <p className="small" style={{ color: "var(--danger)" }}>কিছু বইয়ের মজুদ যথেষ্ট নেই।</p>}
              {needsParty && !partyId && lines.length > 0 && <p className="small muted">পার্টি বেছে নিন।</p>}
              <button className="btn btn-primary btn-block" type="submit" disabled={missing || pending}>
                {pending ? "সেভ হচ্ছে…" : editing ? "পরিবর্তন সেভ করুন" : `${DOC_TYPES[type].label} সেভ করুন`}
              </button>
              <Link className="btn btn-ghost btn-block" href={initial ? `/documents/${initial.id}` : "/documents"}>বাতিল</Link>
            </div>
          </section>
        </aside>
      </div>
    </form>
  );
}

function BookPicker({ books, onPick }: { books: BookOption[]; onPick: (id: number) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/-/g, "");
    if (!s) return books.slice(0, 12);
    return books.filter((b) =>
      b.title.toLowerCase().includes(s) || b.author.toLowerCase().includes(s) || (b.isbn ?? "").toLowerCase().includes(s),
    ).slice(0, 30);
  }, [q, books]);

  function pick(id: number) {
    onPick(id);
    setQ("");
    setOpen(false);
    setActive(0);
  }
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const exact = books.find((b) => b.isbn && b.isbn === q.trim().replace(/-/g, ""));
      const chosen = exact ?? results[active];
      if (chosen) pick(chosen.id);
    } else if (e.key === "Escape") setOpen(false);
  }

  return (
    <div className="combo">
      <div className="input-icon">
        <Icon name="search" size={16} />
        <input
          className="input" value={q} placeholder="বই খুঁজে যোগ করুন…" role="combobox"
          aria-expanded={open} aria-controls="book-list" aria-autocomplete="list" autoComplete="off"
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey}
        />
      </div>
      {open && (
        <ul className="combo-list" id="book-list" role="listbox">
          {results.length === 0 ? <li aria-disabled>কোনো বই মেলেনি</li> : results.map((b, i) => (
            <li key={b.id} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); pick(b.id); }} onMouseEnter={() => setActive(i)}>
              <span><span className="t">{b.title}</span><br /><span className="m">{b.author}{b.isbn ? ` · ${b.isbn}` : ""}</span></span>
              <span className="m">{price(b.mrp)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

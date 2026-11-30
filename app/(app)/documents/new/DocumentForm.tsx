"use client";

import Link from "next/link";
import { startTransition, useActionState, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/Icon";
import { PartyPicker } from "@/components/PartyPicker";
import { createDocument, updateDocument } from "@/lib/actions/documents";
import { DOC_TYPES, PAY_METHODS, type DocType } from "@/lib/constants";
import { num, price, tk } from "@/lib/format";
import type { BookOption } from "@/lib/queries";

type Loc = { id: number; name: string };
type Party = { id: number; name: string; kind: string; phone?: string | null; default_discount: number };
/**
 * price = মুদ্রিত মূল্য, disc = ছাড় %, sale = বিক্রয় মূল্য (প্রতি কপি)। disc ও sale একে অপরের সাথে মিলে থাকে।
 * own = বইটির উৎপাদক নিজে নিচ্ছেন — শুধু স্টক কমে, মূল্য নেই।
 */
type Line = { key: number; bookId: number; qty: string; price: string; disc: string; sale: string; own: boolean };

const REF_LABEL: Record<DocType, string> = {
  receive: "প্রেসের বিল নং", dispatch: "পার্টির অর্ডার নং", return: "ফেরত স্লিপ নং",
  transfer: "রেফারেন্স", adjust: "রেফারেন্স", gift: "রেফারেন্স",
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
  charges: { label: string; amount: number; kind: string }[];
  /** চালানের সাথেই পাওয়া/দেওয়া টাকা (রশিদ নম্বর এডিটে একই থাকে) */
  payment?: { amount: number; method: string; pay_no: string } | null;
};

/** kind: charge = যোগ হয় (+), discount = বিশেষ ছাড়, বাদ যায় (−)। amount সবসময় ধনাত্মক লেখা হয়। */
type Charge = { key: number; kind: "charge" | "discount"; label: string; amount: string };
const CHARGE_PRESETS = ["কুরিয়ার / পরিবহন খরচ", "প্যাকিং খরচ", "লেবার / কুলি খরচ", "ভ্যাট", "অন্যান্য খরচ"];
const DISCOUNT_PRESETS = ["বিশেষ ছাড়", "নগদ পরিশোধের ছাড়", "বইমেলা ছাড়", "রাউন্ড ফিগার সমন্বয়"];

/** পার্টির ধরন অনুযায়ী দর: পরিবেশক/বইবিক্রেতা/প্রতিষ্ঠান → পাইকারী, ব্যক্তি/পাঠক → খুচরা */
const WHOLESALE_KINDS = ["distributor", "bookshop", "producer", "press"];

type PayMode = "credit" | "full" | "partial";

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
  const isGift = type === "gift";
  const needsFrom = type === "dispatch" || type === "transfer" || isGift;
  const needsTo = type !== "dispatch" && !isGift;
  const needsParty = priced;
  const showParty = priced || isGift;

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
   *  - বইয়ের উৎপাদক নিজে নিলে/ফেরত দিলে: মূল্য নেই, শুধু স্টক ("নিজস্ব বই")
   *  - পার্টির নিজস্ব ছাড় থাকলে সেটা; না থাকলে পাইকারী (পরিবেশক/বইবিক্রেতা) বা খুচরা (ব্যক্তি/পাঠক) দর
   *  - উপহার: মূল্য নেই
   */
  const pricing = (bookId: number, pid: number): Omit<Line, "key" | "bookId" | "qty"> => {
    const b = bookById.get(bookId);
    if (!b) return { price: "0", disc: "0", sale: "0", own: false };
    if (type === "receive") {
      const rate = String(b.stock_price || b.cost);
      return { price: rate, disc: "0", sale: rate, own: false };
    }
    if (isGift) return { price: String(b.mrp), disc: "100", sale: "0", own: false };
    if (b.producer_id && b.producer_id === pid) return { price: String(b.mrp), disc: "100", sale: "0", own: true };
    const party = parties.find((p) => p.id === pid);
    if (party && party.default_discount > 0) {
      const d = String(party.default_discount);
      return { price: String(b.mrp), disc: d, sale: saleFrom(String(b.mrp), d), own: false };
    }
    const rate = party && WHOLESALE_KINDS.includes(party.kind) ? b.wholesale_rate : b.sale_rate;
    const sale = String(rate > 0 ? rate : b.mrp);
    return { price: String(b.mrp), disc: discFrom(String(b.mrp), sale), sale, own: false };
  };
  const newLine = (bookId: number): Line => ({ key: keyRef.current++, bookId, qty: "", ...pricing(bookId, partyId) });
  const [lines, setLines] = useState<Line[]>(() => {
    if (initial) {
      return initial.lines.map((l) => {
        const b = bookById.get(l.book_id);
        return {
          key: keyRef.current++, bookId: l.book_id, qty: String(l.qty), price: String(l.unit_price),
          disc: String(l.discount_pct), sale: String(l.sale_price),
          own: Boolean(b?.producer_id && b.producer_id === initial.party_id && type !== "receive"),
        };
      });
    }
    return initialBook && bookById.has(initialBook) ? [newLine(initialBook)] : [];
  });

  // ---- অতিরিক্ত চার্জ ও বিশেষ ছাড় ----
  const chargeKey = useRef(1);
  const [charges, setCharges] = useState<Charge[]>(() =>
    (initial?.charges ?? []).map((c) => ({
      key: chargeKey.current++, kind: c.kind === "discount" || c.amount < 0 ? "discount" : "charge",
      label: c.label, amount: String(Math.abs(c.amount)),
    })));
  const signed = (c: Charge) => (Number(c.amount) || 0) * (c.kind === "discount" ? -1 : 1);
  const chargesTotal = charges.reduce((a, c) => a + signed(c), 0);
  const badCharge = charges.some((c) => Number(c.amount) && !c.label.trim());
  const negCharge = charges.some((c) => Number(c.amount) < 0);
  const updateCharge = (key: number, patch: Partial<Charge>) => setCharges((cs) => cs.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const addCharge = (kind: Charge["kind"]) => {
    const key = chargeKey.current++;
    setCharges((cs) => [...cs, { key, kind, label: kind === "discount" ? "বিশেষ ছাড়" : "", amount: "" }]);
    setTimeout(() => document.getElementById(`charge-${key}`)?.focus(), 0);
  };

  // ---- স্টক ----
  const outLoc = type === "adjust" ? to : from;
  const checkOut = type === "dispatch" || type === "transfer" || type === "adjust" || isGift;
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
      a.gross += l.own ? 0 : q * (Number(l.price) || 0); // উৎপাদকের নিজস্ব বই মূল্যহীন
      a.net += q * (Number(l.sale) || 0);
      return a;
    },
    { copies: 0, gross: 0, net: 0 },
  );
  const grand = totals.net + chargesTotal;

  // ---- পরিশোধ (শুধু নতুন চালানে; উৎপাদকের কাছ থেকে গ্রহণ কনসাইনমেন্ট, তাই নেই) ----
  const party = parties.find((p) => p.id === partyId);
  const onAccount = priced && !!party && !(type === "receive" && party.kind === "producer");
  const showPayment = onAccount;
  // এডিটে: আগে চালানের সাথে যে টাকা নেওয়া/দেওয়া হয়েছিল তা আগে থেকে বসানো থাকে
  const initPay = initial?.payment && initial.payment.amount > 0 ? initial.payment : null;
  const [payMode, setPayMode] = useState<PayMode>(initPay ? "partial" : "credit");
  const [payMethod, setPayMethod] = useState(initPay?.method ?? "cash");
  const [payAmount, setPayAmount] = useState(initPay ? String(initPay.amount) : "");
  const paid = payMode === "full" ? Math.max(0, grand) : payMode === "partial" ? Math.max(0, Number(payAmount) || 0) : 0;
  const overPaid = payMode === "partial" && paid > Math.max(0, grand) + 0.001;
  const PAY_TEXT = type === "dispatch"
    ? { title: "পরিশোধ", credit: "বাকি", full: "নগদ সম্পূর্ণ", partial: "আংশিক নগদ", paid: "নগদ পাওয়া গেল", due: "বাকি থাকল" }
    : type === "receive"
      ? { title: "প্রেসকে পরিশোধ", credit: "বাকি (পরে পরিশোধ)", full: "সম্পূর্ণ পরিশোধ", partial: "আংশিক পরিশোধ", paid: "পরিশোধ করা হলো", due: "দেনা থাকল" }
      : { title: "ফেরতের টাকা", credit: "বাকির সাথে সমন্বয়", full: "সম্পূর্ণ নগদ ফেরত", partial: "আংশিক নগদ ফেরত", paid: "নগদ ফেরত দেওয়া হলো", due: "হিসাবে সমন্বয় হবে" };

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
  const missing = lines.length === 0 || badCharge || negCharge || invalidLine || anyShort || sameLoc || overPaid ||
    (needsParty && !partyId) || (needsFrom && !from) || (needsTo && !to);

  function submit() {
    const payload = {
      type, doc_date: docDate, reference, note,
      from_location_id: needsFrom ? from : null,
      to_location_id: needsTo ? to : null,
      party_id: showParty && partyId ? partyId : null,
      lines: lines.map((l) => ({
        book_id: l.bookId, qty: Math.trunc(Number(l.qty)),
        unit_price: priced || isGift ? Number(l.price) || 0 : 0,
        discount_pct: priced ? Number(l.disc) || 0 : 0,
        sale_price: priced ? Number(l.sale) || 0 : 0,
      })),
      charges: priced
        ? charges.filter((c) => Number(c.amount)).map((c) => ({ label: c.label.trim(), amount: Math.abs(Number(c.amount)), kind: c.kind }))
        : [],
      payment: showPayment && paid > 0 ? { amount: Math.round(paid * 100) / 100, method: payMethod } : null,
      // এডিটে চালানের সাথের পরিশোধও হালনাগাদ হবে (০ দিলে মুছে যাবে)
      payment_sync: editing,
    };
    const fd = new FormData();
    fd.set("payload", JSON.stringify(payload));
    startTransition(() => run(fd));
  }

  const partyLabel = type === "receive" ? "উৎপাদক / প্রেস" : type === "return" ? "যার কাছ থেকে ফেরত"
    : isGift ? "প্রাপক" : "ক্রেতা / বইবিক্রেতা / উৎপাদক";
  const supplierKinds = ["producer", "press"];
  const partyChoices = type === "receive"
    ? [...parties.filter((p) => supplierKinds.includes(p.kind)), ...parties.filter((p) => !supplierKinds.includes(p.kind))]
    : [...parties.filter((p) => p.kind !== "press"), ...parties.filter((p) => p.kind === "press")];
  const ownLines = lines.filter((l) => l.own).length;
  const giftValue = isGift ? lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.price) || 0), 0) : 0;

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!missing) submit(); }}>
      {state.error && <div className="alert alert-error" role="alert"><Icon name="alert" size={17} /><span>{state.error}</span></div>}
      <div className="grid-main">
        <div className="stack">
          <section className="card">
            <div className="card-head"><div><h2>চালানের তথ্য</h2><p>{DOC_TYPES[type].help}</p></div></div>
            <div className="card-body form-grid">
              {showParty && (
                <div className="field col-6">
                  <label htmlFor="party">
                    {partyLabel}{needsParty ? <span className="req">*</span> : <span className="muted small"> (ঐচ্ছিক)</span>}
                  </label>
                  <PartyPicker id="party" parties={partyChoices} value={partyId} onChange={choosePartyId} required={needsParty}
                    noneLabel={needsParty ? undefined : "— নির্দিষ্ট নয় —"}
                    meta={(p) => (p.kind !== "producer" && p.default_discount ? `${p.default_discount}% ছাড়` : "")} />
                  {parties.length === 0 && <p className="hint">কোনো পার্টি নেই — <Link className="link" href="/parties/new">যোগ করুন</Link></p>}
                  {priced && type !== "receive" && party && (
                    <p className="hint">
                      দর: <b>{party.default_discount > 0 ? `পার্টির নিজস্ব ছাড় ${party.default_discount}%`
                        : WHOLESALE_KINDS.includes(party.kind) ? "পাইকারী দর" : "খুচরা দর"}</b>
                      {ownLines > 0 ? ` · ${num(ownLines)}টি বই উৎপাদকের নিজের — মূল্য নেই, শুধু স্টক কমবে` : ""}। পার্টি বদলালে সব লাইনের দাম আবার বসে।
                    </p>
                  )}
                  {type === "receive" && party?.kind === "producer" && (
                    <p className="hint">উৎপাদকের বই কনসাইনমেন্টে রাখা হচ্ছে — এখন কোনো দেনা হবে না; অন্যের কাছে বিক্রি হলে গুদামজাত মূল্য উৎপাদকের পাওনা হবে।</p>
                  )}
                  {isGift && <p className="hint">কাকে দেওয়া হলো তা নোটেও লিখতে পারেন। টাকার হিসাব হবে না; উৎপাদকের বই হলে গুদামজাত মূল্য উৎপাদকের পাওনা হবে।</p>}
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
                <label htmlFor="note">{type === "adjust" ? "সমন্বয়ের কারণ" : isGift ? "কাকে ও কেন" : "নোট"}</label>
                <input className="input" id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300}
                  placeholder={type === "adjust" ? "যেমন: বার্ষিক গণনা, পানিতে নষ্ট ২ কপি" : isGift ? "যেমন: লেখককে সৌজন্য কপি, পত্রিকায় রিভিউ কপি"
                    : type === "dispatch" ? "যেমন: কুরিয়ারে পাঠানো, পরিবহন খরচ ক্রেতার" : ""} />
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
                      {isGift && <><th className="num">মুদ্রিত মূল্য</th><th className="num">মোট (মুদ্রিত মূল্যে)</th></>}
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
                              {l.own && <span className="badge plain tone-move" style={{ marginLeft: 8 }} title="বইটির উৎপাদক নিজে নিচ্ছেন — শুধু স্টক কমবে">নিজস্ব বই · মূল্য নেই</span>}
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
                          {type === "receive" && (
                            <td className="num"><input className="input input-sm w-price num" type="number" min={0} step="0.01" value={l.price} aria-label="প্রতি কপি দর"
                              onChange={(e) => update(l.key, { price: e.target.value, sale: e.target.value })} /></td>
                          )}
                          {priced && type !== "receive" && (l.own ? (
                            <>
                              <td className="num muted">{price(Number(l.price))}</td>
                              <td className="num muted">—</td>
                              <td className="num muted">৳0</td>
                            </>
                          ) : (
                            <>
                              <td className="num"><input className="input input-sm w-price num" type="number" min={0} step="0.01" value={l.price} aria-label="মুদ্রিত মূল্য"
                                onChange={(e) => update(l.key, { price: e.target.value, sale: saleFrom(e.target.value, l.disc) })} /></td>
                              <td className="num"><input className="input input-sm w-disc num" type="number" min={0} max={100} step="any" value={l.disc} aria-label="ছাড় %"
                                onChange={(e) => update(l.key, { disc: e.target.value, sale: saleFrom(l.price, e.target.value) })} /></td>
                              <td className="num"><input className="input input-sm w-price num" type="number" min={0} step="0.01" value={l.sale} aria-label="বিক্রয় মূল্য"
                                onChange={(e) => update(l.key, { sale: e.target.value, disc: discFrom(l.price, e.target.value) })} /></td>
                            </>
                          ))}
                          {priced && <td className="num"><b>{tk((Math.abs(Number(l.qty)) || 0) * (Number(l.sale) || 0))}</b></td>}
                          {isGift && (
                            <>
                              <td className="num muted">{price(Number(l.price))}</td>
                              <td className="num">{tk((Number(l.qty) || 0) * (Number(l.price) || 0))}</td>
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
                <div><h2>চার্জ ও বিশেষ ছাড়</h2><p>চার্জ মোটের সাথে যোগ হয়, বিশেষ ছাড় মোট থেকে বাদ যায়</p></div>
                <div className="actions">
                  <button type="button" className="btn btn-sm" onClick={() => addCharge("charge")}>
                    <Icon name="plus" size={14} />চার্জ যোগ করুন
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => addCharge("discount")}>
                    <span aria-hidden style={{ fontWeight: 800 }}>−</span> বিশেষ ছাড়
                  </button>
                </div>
              </div>
              {charges.length > 0 && (
                <div className="card-body stack" style={{ gap: 10 }}>
                  <datalist id="charge-presets">{CHARGE_PRESETS.map((c) => <option key={c} value={c} />)}</datalist>
                  <datalist id="discount-presets">{DISCOUNT_PRESETS.map((c) => <option key={c} value={c} />)}</datalist>
                  {charges.map((c) => (
                    <div key={c.key} className="charge-row">
                      <span className={`badge plain ${c.kind === "discount" ? "tone-ok" : "tone-out"}`} style={{ justifySelf: "start" }}>
                        {c.kind === "discount" ? "− ছাড়" : "+ চার্জ"}
                      </span>
                      <input id={`charge-${c.key}`} className="input" list={c.kind === "discount" ? "discount-presets" : "charge-presets"}
                        placeholder={c.kind === "discount" ? "ছাড়ের নাম" : "চার্জের নাম"} aria-label={c.kind === "discount" ? "ছাড়ের নাম" : "চার্জের নাম"}
                        value={c.label} onChange={(e) => updateCharge(c.key, { label: e.target.value })} />
                      <input className="input num" type="number" min={0} step="0.01" placeholder="৳" aria-label={c.kind === "discount" ? "ছাড়ের পরিমাণ" : "চার্জের পরিমাণ"}
                        value={c.amount} onChange={(e) => updateCharge(c.key, { amount: e.target.value })} />
                      <button type="button" className="btn btn-ghost btn-sm" aria-label="সরান" onClick={() => setCharges((cs) => cs.filter((x) => x.key !== c.key))}>
                        <Icon name="x" size={16} />
                      </button>
                    </div>
                  ))}
                  {badCharge && <p className="hint" style={{ color: "var(--danger)" }}>প্রতিটি চার্জ ও ছাড়ের নাম লিখুন।</p>}
                  {negCharge && <p className="hint" style={{ color: "var(--danger)" }}>পরিমাণ ধনাত্মক লিখুন — ছাড় নিজে থেকেই বাদ যায়।</p>}
                </div>
              )}
            </section>
          )}

          {showPayment && (
            <section className="card">
              <div className="card-head"><div><h2>{PAY_TEXT.title}</h2><p>{editing
                ? <>চালানের সাথেই নেওয়া/দেওয়া টাকা{initPay ? <> (রশিদ <span className="mono">{initPay.pay_no}</span>)</> : ""}। পরে আলাদাভাবে নেওয়া আদায় “আদায় ও পরিশোধ” মেনুতে থাকে।</>
                : "বাকি থাকলে পরে “আদায় ও পরিশোধ” মেনু থেকে নেওয়া/দেওয়া যাবে"}</p></div></div>
              <div className="card-body form-grid">
                <div className="field col-12">
                  <div className="seg" role="radiogroup" aria-label={PAY_TEXT.title}>
                    {(["credit", "full", "partial"] as PayMode[]).map((m) => (
                      <label key={m}>
                        <input type="radio" name="paymode" value={m} checked={payMode === m} onChange={() => setPayMode(m)} />
                        <span>{PAY_TEXT[m]}</span>
                      </label>
                    ))}
                  </div>
                </div>
                {payMode !== "credit" && (
                  <>
                    <div className="field col-6">
                      <label htmlFor="paymethod">মাধ্যম</label>
                      <select className="select" id="paymethod" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                        {Object.entries(PAY_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                    <div className="field col-6">
                      <label htmlFor="payamount">পরিমাণ ৳</label>
                      {payMode === "full" ? (
                        <input className="input num" id="payamount" value={fmt(Math.max(0, grand))} readOnly style={{ background: "var(--surface-2)" }} />
                      ) : (
                        <input className="input num" id="payamount" type="number" min={0} step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
                      )}
                      {overPaid && <p className="hint" style={{ color: "var(--danger)" }}>মোটের চেয়ে বেশি হতে পারে না</p>}
                    </div>
                  </>
                )}
              </div>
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
                {isGift && <div><span className="muted">মুদ্রিত মূল্যে</span><span>{tk(giftValue)}</span></div>}
                {priced && (
                  <>
                    <div><span className="muted">{type === "receive" ? "মোট মূল্য" : "মুদ্রিত মূল্যে মোট"}</span><span>{price(totals.gross)}</span></div>
                    {type !== "receive" && <div><span className="muted">কমিশন / ছাড়</span><span>− {price(totals.gross - totals.net)}</span></div>}
                    {charges.filter((c) => Number(c.amount)).map((c) => (
                      <div key={c.key}><span className="muted">{c.label || (c.kind === "discount" ? "ছাড়" : "চার্জ")}</span><span>{c.kind === "discount" ? "− " : "+ "}{price(Math.abs(Number(c.amount)))}</span></div>
                    ))}
                    <div className="grand"><span>{type === "receive" ? "মোট বিল" : type === "return" ? "ফেরত মূল্য" : "প্রদেয়"}</span><span>{tk(grand)}</span></div>
                    {showPayment && payMode !== "credit" && (
                      <>
                        <div><span className="muted">{PAY_TEXT.paid}</span><span>{tk(paid)}</span></div>
                        <div><span className="muted">{PAY_TEXT.due}</span><span><b>{tk(Math.max(0, grand - paid))}</b></span></div>
                      </>
                    )}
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

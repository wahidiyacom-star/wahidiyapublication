"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { createPayment, partyDues as fetchDues } from "@/lib/actions/payments";
import { PAY_METHODS, balanceLabel } from "@/lib/constants";
import { date, tk } from "@/lib/format";

type P = { id: number; name: string; kind: string; balance: number };
type Due = { id: number; doc_no: string; doc_date: string; party_id: number; type: string; total: number; due: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

export function PaymentForm({ parties, dues, initialDir, initialParty, today }: {
  parties: P[]; dues: Due[]; initialDir: "in" | "out"; initialParty: number; today: string;
}) {
  const [dir, setDir] = useState<"in" | "out">(initialDir);
  const [partyId, setPartyId] = useState(initialParty);
  const [amount, setAmount] = useState("");
  const [waiver, setWaiver] = useState("");
  // পার্টি বদলালে সেই পার্টির বাকি চালান সার্ভার থেকে আনা হয়
  const [dueList, setDueList] = useState<Due[]>(dues);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    let live = true;
    setDueList([]);
    if (partyId) fetchDues(partyId).then((r) => { if (live) setDueList(r); }).catch(() => {});
    return () => { live = false; };
  }, [partyId]);
  const party = parties.find((p) => p.id === partyId);
  const bal = party?.balance ?? 0;
  // আদায়ের ক্ষেত্রে পার্টির পাওনা = ধনাত্মক ব্যালান্স; পরিশোধের ক্ষেত্রে আমাদের দেনা = ঋণাত্মক ব্যালান্স
  const outstanding = Math.max(0, dir === "in" ? bal : -bal);
  const settle = (Number(amount) || 0) + (Number(waiver) || 0);
  const after = dir === "in" ? bal - settle : bal + settle;
  const partyDues = useMemo(
    () => dueList.filter((d) => d.party_id === partyId && d.type === (dir === "in" ? "dispatch" : "receive")),
    [dueList, partyId, dir],
  );
  const sorted = useMemo(() => {
    // যাদের বকেয়া এই দিকের, তারা আগে
    const has = (p: P) => (dir === "in" ? p.balance > 0 : p.balance < 0);
    return [...parties].sort((a, b) => Number(has(b)) - Number(has(a)) || a.name.localeCompare(b.name, "bn"));
  }, [parties, dir]);

  return (
    <ActionForm action={createPayment}>
      <input type="hidden" name="direction" value={dir} />
      <div className="grid-main">
        <section className="card">
          <div className="card-body form-grid">
            <div className="field col-12">
              <div className="seg" role="radiogroup" aria-label="ধরন">
                <label><input type="radio" name="_dir" checked={dir === "in"} onChange={() => setDir("in")} /><span>আদায় — পার্টি টাকা দিল</span></label>
                <label><input type="radio" name="_dir" checked={dir === "out"} onChange={() => setDir("out")} /><span>পরিশোধ — আমরা টাকা দিলাম</span></label>
              </div>
            </div>
            <div className="field col-8">
              <label htmlFor="party_id">পার্টি<span className="req">*</span></label>
              <select className="select" id="party_id" name="party_id" value={partyId} onChange={(e) => setPartyId(Number(e.target.value))} required>
                <option value={0}>বেছে নিন…</option>
                {sorted.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}{Math.abs(p.balance) > 0.004 ? ` — ${balanceLabel(p.balance)} ${tk(Math.abs(p.balance))}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="field col-4">
              <label htmlFor="pay_date">তারিখ<span className="req">*</span></label>
              <input className="input" id="pay_date" name="pay_date" type="date" defaultValue={today} required />
            </div>
            <div className="field col-4">
              <label htmlFor="amount">{dir === "in" ? "আদায় (নগদ/ব্যাংক) ৳" : "পরিশোধ ৳"}</label>
              <input className="input num" id="amount" name="amount" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
              {outstanding > 0 && (
                <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 4, paddingInline: 0 }}
                  onClick={() => { setAmount(String(r2(outstanding))); setWaiver(""); }}>
                  পুরো {dir === "in" ? "পাওনা" : "দেনা"} {tk(outstanding)} বসান
                </button>
              )}
            </div>
            <div className="field col-4">
              <label htmlFor="waiver">মওকুফ ৳ <span className="muted small">(ঐচ্ছিক)</span></label>
              <input className="input num" id="waiver" name="waiver" type="number" min={0} step="0.01" value={waiver} onChange={(e) => setWaiver(e.target.value)} />
              {outstanding > (Number(amount) || 0) && (Number(amount) || 0) > 0 && (
                <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 4, paddingInline: 0 }}
                  onClick={() => setWaiver(String(r2(outstanding - (Number(amount) || 0))))}>
                  বাকি {tk(outstanding - (Number(amount) || 0))} মওকুফ করুন
                </button>
              )}
            </div>
            <div className="field col-4">
              <label htmlFor="method">মাধ্যম</label>
              <select className="select" id="method" name="method" defaultValue="cash">
                {Object.entries(PAY_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="field col-6">
              <label htmlFor="reference">লেনদেন / চেক নং <span className="muted small">(ঐচ্ছিক)</span></label>
              <input className="input" id="reference" name="reference" maxLength={80} placeholder="যেমন: বিকাশ TrxID, চেক নম্বর" />
            </div>
            <div className="field col-6">
              <label htmlFor="note">নোট</label>
              <input className="input" id="note" name="note" maxLength={300} placeholder={Number(waiver) ? "মওকুফের কারণ লিখুন" : ""} />
            </div>
          </div>
          <div className="card-foot form-actions">
            <Link className="btn btn-ghost" href="/payments">বাতিল</Link>
            <button className="btn btn-primary" type="submit" disabled={!partyId || settle <= 0}>
              {dir === "in" ? "আদায় সেভ করুন" : "পরিশোধ সেভ করুন"}
            </button>
          </div>
        </section>

        <aside className="stack">
          <section className="card">
            <div className="card-head"><h2>পার্টির হিসাব</h2></div>
            <div className="card-body">
              {!party ? <p className="muted">পার্টি বেছে নিন।</p> : (
                <div className="totals">
                  <div><span className="muted">বর্তমান</span><span><b>{balanceLabel(bal)} {tk(Math.abs(bal))}</b></span></div>
                  {settle > 0 && <>
                    <div><span className="muted">{dir === "in" ? "আদায়" : "পরিশোধ"}</span><span>{tk(Number(amount) || 0)}</span></div>
                    {Number(waiver) > 0 && <div><span className="muted">মওকুফ</span><span>{tk(Number(waiver))}</span></div>}
                    <div className="grand"><span>এরপর</span><span>{balanceLabel(after)} {tk(Math.abs(after))}</span></div>
                  </>}
                  {settle > outstanding + 0.004 && outstanding >= 0 && (
                    <p className="hint" style={{ color: "var(--warn)" }}>বকেয়ার চেয়ে বেশি — অতিরিক্ত অংশ অগ্রিম হিসেবে থাকবে।</p>
                  )}
                </div>
              )}
            </div>
            {partyDues.length > 0 && (
              <div className="card-body" style={{ borderTop: "1px solid var(--border)" }}>
                <h3 style={{ marginBottom: 8 }}>বাকি চালান</h3>
                <ul className="plain-list">
                  {partyDues.map((d) => (
                    <li key={d.id}>
                      <Link className="link mono" href={`/documents/${d.id}`}>{d.doc_no}</Link>
                      <span className="muted small"> {date(d.doc_date)}</span>
                      <b style={{ float: "right" }}>{tk(d.due)}</b>
                    </li>
                  ))}
                </ul>
                <p className="hint">{dir === "in" ? "আদায়" : "পরিশোধ"} আগে সবচেয়ে পুরনো চালান থেকে শোধ হয়।</p>
              </div>
            )}
          </section>
        </aside>
      </div>
    </ActionForm>
  );
}

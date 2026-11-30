"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { PartyPicker } from "@/components/PartyPicker";
import { createPayment, partyDues as fetchDues } from "@/lib/actions/payments";
import { PAY_METHODS, balanceLabel } from "@/lib/constants";
import { date, tk } from "@/lib/format";

type P = { id: number; name: string; kind: string; phone?: string | null; balance: number };
type Due = { id: number; doc_no: string; doc_date: string; party_id: number; type: string; total: number; due: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

export function PaymentForm({ parties, dues, initialDir, initialParty, initialDoc = 0, today }: {
  parties: P[]; dues: Due[]; initialDir: "in" | "out"; initialParty: number; initialDoc?: number; today: string;
}) {
  const [dir, setDir] = useState<"in" | "out">(initialDir);
  const [partyId, setPartyId] = useState(initialParty);
  const initDue = dues.find((d) => d.id === initialDoc);
  const [amount, setAmount] = useState(initDue ? String(initDue.due) : "");
  // কোন চালানের বাকি আদায় হচ্ছে (০ = নির্দিষ্ট নয়, পুরনো বাকি থেকে শোধ হবে)
  const [docId, setDocId] = useState(initDue ? initDue.id : 0);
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
  // পার্টি বা ধরন বদলালে বাছাই করা চালান আর প্রযোজ্য নয়
  const firstSel = useRef(true);
  useEffect(() => { if (firstSel.current) { firstSel.current = false; return; } setDocId(0); }, [partyId, dir]);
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
      <input type="hidden" name="document_id" value={docId || ""} />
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
              <PartyPicker id="party_id" name="party_id" parties={sorted} value={partyId} onChange={setPartyId} required
                meta={(p) => (Math.abs(p.balance) > 0.004 ? `${balanceLabel(p.balance)} ${tk(Math.abs(p.balance))}` : "")} />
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
                <h3 style={{ marginBottom: 4 }}>কোন চালানের বাকি?</h3>
                <p className="hint" style={{ marginTop: 0, marginBottom: 8 }}>বাছাই করলে রসিদে ও চালানে দেখাবে কোন চালানের টাকা {dir === "in" ? "আদায়" : "পরিশোধ"} হলো।</p>
                <div className="stack" style={{ gap: 6 }}>
                  <label className="due-pick">
                    <input type="radio" name="_doc" checked={docId === 0} onChange={() => setDocId(0)} />
                    <span>নির্দিষ্ট নয় <span className="muted small">— পুরনো বাকি থেকে শোধ হবে</span></span>
                  </label>
                  {partyDues.map((d) => (
                    <label className="due-pick" key={d.id}>
                      <input type="radio" name="_doc" checked={docId === d.id}
                        onChange={() => { setDocId(d.id); if (!amount) setAmount(String(d.due)); }} />
                      <span>
                        <span className="mono">{d.doc_no}</span> <span className="muted small">{date(d.doc_date)}</span>
                        <b style={{ float: "right" }}>{tk(d.due)}</b>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </section>
        </aside>
      </div>
    </ActionForm>
  );
}

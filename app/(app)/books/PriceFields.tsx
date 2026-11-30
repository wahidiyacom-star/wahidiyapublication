"use client";

import { useState } from "react";

const r2 = (n: number) => Math.round(n * 100) / 100;
const s2 = (n: number) => (Number.isFinite(n) ? String(r2(n)) : "");
const rateFrom = (m: string, d: string) => (m === "" ? "" : s2((Number(m) || 0) * (1 - (Number(d) || 0) / 100)));
const discFrom = (m: string, r: string) => {
  const mv = Number(m) || 0;
  return mv > 0 && r !== "" ? s2(Math.min(100, Math.max(0, (1 - (Number(r) || 0) / mv) * 100))) : "0";
};

/**
 * মুদ্রিত মূল্য, আর তার সাথে দুই রকম দর:
 *  - খুচরা কমিশন % ↔ খুচরা দর (ব্যক্তি / পাঠক)
 *  - পাইকারী কমিশন % ↔ পাইকারী দর (পরিবেশক / বইবিক্রেতা)
 * কমিশন % লিখলে দর হিসাব হয়, দর লিখলে কমিশন % হিসাব হয়;
 * মুদ্রিত মূল্য বদলালে কমিশন % ঠিক রেখে দুটি দরই নতুন করে হিসাব হয়।
 */
export function PriceFields(p: {
  mrp: string; retailDisc: string; retailRate: string; wholesaleDisc: string; wholesaleRate: string;
}) {
  const [mrp, setMrp] = useState(p.mrp);
  const [rd, setRd] = useState(p.retailDisc || "0");
  const [rr, setRr] = useState(p.retailRate || p.mrp);
  const [wd, setWd] = useState(p.wholesaleDisc || "0");
  const [wr, setWr] = useState(p.wholesaleRate || p.mrp);

  const over = (r: string) => mrp !== "" && r !== "" && Number(r) > Number(mrp);
  const pair = (kind: "retail" | "wholesale") => {
    const isR = kind === "retail";
    const [d, setD, r, setR] = isR ? [rd, setRd, rr, setRr] as const : [wd, setWd, wr, setWr] as const;
    const name = isR ? { d: "sale_discount", r: "sale_rate" } : { d: "wholesale_discount", r: "wholesale_rate" };
    const label = isR ? "খুচরা" : "পাইকারী";
    return (
      <>
        <div className="field col-4">
          <label htmlFor={name.d}>{label} কমিশন %</label>
          <input className="input" id={name.d} name={name.d} type="number" min={0} max={100} step="any" value={d}
            onChange={(e) => { setD(e.target.value); setR(rateFrom(mrp, e.target.value)); }} />
          <p className="hint">{isR ? "ব্যক্তি / পাঠককে দিলে" : "পরিবেশক / বইবিক্রেতাকে দিলে"}</p>
        </div>
        <div className="field col-4">
          <label htmlFor={name.r}>{label} দর ৳</label>
          <input className="input" id={name.r} name={name.r} type="number" min={0} step="0.01" value={r}
            onChange={(e) => { setR(e.target.value); setD(discFrom(mrp, e.target.value)); }} />
          <p className="hint" style={over(r) ? { color: "var(--danger)" } : undefined}>
            {over(r) ? "দর মুদ্রিত মূল্যের বেশি" : "লিখলে কমিশন % নিজে বসবে"}
          </p>
        </div>
      </>
    );
  };

  return (
    <>
      <div className="field col-4">
        <label htmlFor="mrp">মুদ্রিত মূল্য (MRP) ৳<span className="req">*</span></label>
        <input className="input" id="mrp" name="mrp" type="number" min={0} step="0.01" required value={mrp}
          onChange={(e) => {
            setMrp(e.target.value);
            setRr(rateFrom(e.target.value, rd));
            setWr(rateFrom(e.target.value, wd));
          }} />
        <p className="hint">বইয়ের গায়ে ছাপা দাম</p>
      </div>
      {pair("retail")}
      <div className="col-4 spacer-md" aria-hidden />
      {pair("wholesale")}
    </>
  );
}

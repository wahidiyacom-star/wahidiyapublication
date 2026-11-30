"use client";

import { useState } from "react";

const r2 = (n: number) => Math.round(n * 100) / 100;
const s2 = (n: number) => (Number.isFinite(n) ? String(r2(n)) : "");

/**
 * মুদ্রিত মূল্য → ছাড় % ↔ বিক্রয় রেট।
 * ছাড় % লিখলে রেট হিসাব হয়, রেট লিখলে ছাড় % হিসাব হয়; মুদ্রিত মূল্য বদলালে ছাড় % ঠিক রেখে রেট বদলায়।
 */
export function PriceFields({ mrp: mrp0, disc: disc0, rate: rate0 }: { mrp: string; disc: string; rate: string }) {
  const [mrp, setMrp] = useState(mrp0);
  const [disc, setDisc] = useState(disc0 || "0");
  const [rate, setRate] = useState(rate0 || mrp0);

  const rateFrom = (m: string, d: string) => (m === "" ? "" : s2((Number(m) || 0) * (1 - (Number(d) || 0) / 100)));
  const discFrom = (m: string, r: string) => {
    const mv = Number(m) || 0;
    return mv > 0 && r !== "" ? s2(Math.min(100, Math.max(0, (1 - (Number(r) || 0) / mv) * 100))) : "0";
  };
  const over = Number(rate) > Number(mrp) && mrp !== "";

  return (
    <>
      <div className="field col-4">
        <label htmlFor="mrp">মুদ্রিত মূল্য (MRP) ৳<span className="req">*</span></label>
        <input className="input" id="mrp" name="mrp" type="number" min={0} step="0.01" required value={mrp}
          onChange={(e) => { setMrp(e.target.value); setRate(rateFrom(e.target.value, disc)); }} />
        <p className="hint">বইয়ের গায়ে ছাপা দাম</p>
      </div>
      <div className="field col-4">
        <label htmlFor="sale_discount">ছাড় %</label>
        <input className="input" id="sale_discount" name="sale_discount" type="number" min={0} max={100} step="any" value={disc}
          onChange={(e) => { setDisc(e.target.value); setRate(rateFrom(mrp, e.target.value)); }} />
        <p className="hint">লিখলে বিক্রয় রেট নিজে বসবে</p>
      </div>
      <div className="field col-4">
        <label htmlFor="sale_rate">বিক্রয় রেট ৳</label>
        <input className="input" id="sale_rate" name="sale_rate" type="number" min={0} step="0.01" value={rate}
          onChange={(e) => { setRate(e.target.value); setDisc(discFrom(mrp, e.target.value)); }} />
        <p className="hint" style={over ? { color: "var(--danger)" } : undefined}>
          {over ? "বিক্রয় রেট মুদ্রিত মূল্যের বেশি" : "লিখলে ছাড় % নিজে বসবে"}
        </p>
      </div>
    </>
  );
}

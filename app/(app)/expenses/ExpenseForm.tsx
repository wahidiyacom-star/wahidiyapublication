"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Icon } from "@/components/Icon";
import { PAY_METHODS, type FormState } from "@/lib/constants";
import { tk } from "@/lib/format";

export type ExpenseInitial = {
  exp_no: string; exp_date: string; category_id: number; amount: number; method: string;
  paid_to: string | null; reference: string | null; note: string | null;
};

/** খরচ লেখা / এডিট — খাত বাটনে চাপলেই বাছাই, টাকা বড় ঘরে */
export function ExpenseForm({ action, categories, initial, today, defaultCat, defaultDate }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  categories: { id: number; name: string; active: boolean }[];
  initial?: ExpenseInitial | null;
  today: string;
  defaultCat?: number;
  defaultDate?: string;
}) {
  const [cat, setCat] = useState<number>(initial?.category_id ?? defaultCat ?? 0);
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const again = useRef<HTMLInputElement>(null);
  // এডিটে বন্ধ খাতও দেখায়; নতুনে শুধু চালু খাত
  const shown = categories.filter((c) => c.active || c.id === initial?.category_id);
  const amt = Number(amount) || 0;

  return (
    <ActionForm action={action}>
      <input type="hidden" name="category_id" value={cat || ""} />
      <input type="hidden" name="_again" ref={again} defaultValue="" />
      <section className="card">
        <div className="card-body form-grid">
          <div className="field col-12">
            <label>খরচের খাত<span className="req">*</span></label>
            <div className="cat-pick" role="radiogroup" aria-label="খরচের খাত">
              {shown.map((c) => (
                <button key={c.id} type="button" role="radio" aria-checked={cat === c.id}
                  className={cat === c.id ? "on" : ""} onClick={() => setCat(c.id)}>
                  {cat === c.id && <Icon name="check" size={14} />}{c.name}{!c.active && <span className="muted small"> (বন্ধ)</span>}
                </button>
              ))}
            </div>
            <p className="hint">খাত না পেলে অ্যাডমিন <Link className="link" href="/expenses/categories">খাত পাতা</Link> থেকে নতুন খাত যোগ করতে পারেন।</p>
          </div>
          <div className="field col-4">
            <label htmlFor="amount">টাকা ৳<span className="req">*</span></label>
            <input className="input num exp-amount" id="amount" name="amount" type="number" min={0.01} step="0.01" required
              inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus={!initial} />
          </div>
          <div className="field col-4">
            <label htmlFor="exp_date">তারিখ<span className="req">*</span></label>
            <input className="input" id="exp_date" name="exp_date" type="date" max={today} required
              defaultValue={initial?.exp_date ?? defaultDate ?? today} />
          </div>
          <div className="field col-4">
            <label htmlFor="method">মাধ্যম</label>
            <select className="select" id="method" name="method" defaultValue={initial?.method ?? "cash"}>
              {Object.entries(PAY_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field col-6">
            <label htmlFor="paid_to">কাকে দেওয়া হলো <span className="muted small">(ঐচ্ছিক)</span></label>
            <input className="input" id="paid_to" name="paid_to" maxLength={120} defaultValue={initial?.paid_to ?? ""} placeholder="যেমন: সুন্দরবন কুরিয়ার, বাড়িওয়ালা" />
          </div>
          <div className="field col-6">
            <label htmlFor="reference">ভাউচার / TrxID <span className="muted small">(ঐচ্ছিক)</span></label>
            <input className="input" id="reference" name="reference" maxLength={80} defaultValue={initial?.reference ?? ""} />
          </div>
          <div className="field col-12">
            <label htmlFor="note">নোট / বিবরণ</label>
            <input className="input" id="note" name="note" maxLength={300} defaultValue={initial?.note ?? ""} placeholder="যেমন: নভেম্বর মাসের ভাড়া, ২০টি কার্টন" />
          </div>
        </div>
        <div className="card-foot form-actions">
          <Link className="btn btn-ghost" href="/expenses">বাতিল</Link>
          {!initial && (
            <button className="btn" type="submit" disabled={!cat || amt <= 0}
              onClick={() => { if (again.current) again.current.value = "1"; }}>
              সেভ করে আরেকটি
            </button>
          )}
          <button className="btn btn-primary" type="submit" disabled={!cat || amt <= 0}
            onClick={() => { if (again.current) again.current.value = ""; }}>
            {initial ? "পরিবর্তন সেভ করুন" : amt > 0 ? `${tk(amt)} খরচ সেভ করুন` : "খরচ সেভ করুন"}
          </button>
        </div>
      </section>
    </ActionForm>
  );
}

/** অ্যাডমিন: কারণসহ খরচ মোছা */
export function DeleteExpenseForm({ action, no }: { action: (s: FormState, f: FormData) => Promise<FormState>; no: string }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="btn btn-danger" onClick={() => setOpen(true)}><Icon name="trash" size={16} />খরচ মুছুন</button>;
  return (
    <ActionForm action={action}>
      <div className="stack" style={{ gap: 10 }}>
        <p className="small" style={{ color: "var(--danger)" }}><b>{no}</b> স্থায়ীভাবে মুছে যাবে। আগের তথ্য রেকর্ডে থাকবে।</p>
        <div className="field">
          <label htmlFor="exp_reason">মোছার কারণ</label>
          <input className="input" id="exp_reason" name="reason" required autoFocus />
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-danger">নিশ্চিত, মুছুন</button>
          <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>না</button>
        </div>
      </div>
    </ActionForm>
  );
}

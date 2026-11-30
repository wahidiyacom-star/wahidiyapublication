"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import type { FormState } from "@/lib/constants";

export function VoidForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="btn btn-danger btn-block" onClick={() => setOpen(true)}>চালান বাতিল করুন</button>;
  return (
    <ActionForm action={action}>
      <div className="stack" style={{ gap: 10 }}>
        <div className="field">
          <label htmlFor="reason">বাতিলের কারণ</label>
          <input className="input" id="reason" name="reason" required autoFocus placeholder="যেমন: ভুল পার্টিতে লেখা হয়েছিল" />
          <p className="hint">চালান মুছে যাবে না, “বাতিল” চিহ্নিত হবে; স্টক ও পার্টির হিসাব আগের অবস্থায় ফিরবে, আর চালানের সাথে লেখা আদায়/পরিশোধ মুছে যাবে।</p>
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-danger">নিশ্চিত, বাতিল করুন</button>
          <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>না</button>
        </div>
      </div>
    </ActionForm>
  );
}

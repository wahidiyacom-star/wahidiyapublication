"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Icon } from "@/components/Icon";
import type { FormState } from "@/lib/constants";

export function DeletePaymentForm({ action, no }: { action: (s: FormState, f: FormData) => Promise<FormState>; no: string }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="btn btn-danger btn-block" onClick={() => setOpen(true)}><Icon name="trash" size={16} />রসিদ মুছুন</button>;
  return (
    <ActionForm action={action}>
      <div className="stack" style={{ gap: 10 }}>
        <p className="small" style={{ color: "var(--danger)" }}><b>{no}</b> মুছে গেলে পার্টির হিসাব আগের অবস্থায় ফিরবে। আগের তথ্য অডিট লগে থাকবে।</p>
        <div className="field">
          <label htmlFor="pay_reason">মোছার কারণ</label>
          <input className="input" id="pay_reason" name="reason" required autoFocus />
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-danger">নিশ্চিত, মুছুন</button>
          <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>না</button>
        </div>
      </div>
    </ActionForm>
  );
}

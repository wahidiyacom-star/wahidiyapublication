"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Icon } from "@/components/Icon";
import type { FormState } from "@/lib/constants";

export function DeleteForm({ action, docNo }: { action: (s: FormState, f: FormData) => Promise<FormState>; docNo: string }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="btn btn-danger btn-block" onClick={() => setOpen(true)}>
        <Icon name="trash" size={16} />স্থায়ীভাবে মুছুন
      </button>
    );
  }
  return (
    <ActionForm action={action}>
      <div className="stack" style={{ gap: 10 }}>
        <div className="alert alert-error" style={{ margin: 0 }}>
          <Icon name="alert" size={17} /><span><b>{docNo}</b> স্থায়ীভাবে মুছে যাবে, স্টক ও পার্টির হিসাব থেকে এর প্রভাব সরে যাবে, আর চালানের সাথে লেখা আদায়/পরিশোধও মুছে যাবে। এটি ফেরানো যায় না।</span>
        </div>
        <div className="field">
          <label htmlFor="del_reason">মোছার কারণ</label>
          <input className="input" id="del_reason" name="reason" required autoFocus placeholder="যেমন: একই চালান দুবার লেখা হয়েছিল" />
          <p className="hint">কারণ ও চালানের আগের অবস্থা অডিট লগে থাকবে।</p>
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-danger">নিশ্চিত, মুছে ফেলুন</button>
          <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>না</button>
        </div>
      </div>
    </ActionForm>
  );
}

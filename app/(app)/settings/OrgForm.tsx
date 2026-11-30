"use client";

import { useState, type ChangeEvent } from "react";
import { ActionForm } from "@/components/ActionForm";
import { saveOrg } from "@/lib/actions/org";
import type { Org } from "@/lib/org";

export function OrgForm({ org, readOnly }: { org: Org; readOnly: boolean }) {
  const [preview, setPreview] = useState<string | null>(org.logo);
  const [removed, setRemoved] = useState(false);
  const [err, setErr] = useState("");

  function onLogo(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setErr("");
    if (!f) return;
    if (f.size > 300 * 1024) { setErr("লোগোর আকার ৩০০ KB-এর কম হতে হবে।"); e.target.value = ""; return; }
    setRemoved(false);
    setPreview(URL.createObjectURL(f));
  }

  const v = (k: keyof Org) => (org[k] ?? "") as string;
  const field = (k: keyof Org, label: string, cls: string, opts: { hint?: string; type?: string; placeholder?: string; required?: boolean } = {}) => (
    <div className={`field ${cls}`}>
      <label htmlFor={`org_${k}`}>{label}{opts.required && <span className="req">*</span>}</label>
      <input className="input" id={`org_${k}`} name={k} type={opts.type ?? "text"} defaultValue={v(k)}
        placeholder={opts.placeholder} required={opts.required} readOnly={readOnly} />
      {opts.hint && <p className="hint">{opts.hint}</p>}
    </div>
  );

  return (
    <ActionForm action={saveOrg}>
      <div className="org-grid">
        <div className="org-logo">
          <div className="logo-box" aria-label="লোগো">
            {preview && !removed ? <img src={preview} alt="প্রতিষ্ঠানের লোগো" /> : <span className="muted small">লোগো নেই</span>}
          </div>
          {!readOnly && (
            <>
              <label className="btn btn-sm" style={{ marginTop: 10 }}>
                লোগো বাছুন
                <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" onChange={onLogo} className="sr-only" />
              </label>
              {org.logo && (
                <label className="check small" style={{ marginTop: 8 }}>
                  <input type="checkbox" name="remove_logo" checked={removed} onChange={(e) => setRemoved(e.target.checked)} /> লোগো সরান
                </label>
              )}
              <p className="hint" style={{ textAlign: "center" }}>PNG/JPG/WEBP, ৩০০ KB পর্যন্ত। বর্গাকার ছবি ভালো দেখায়।</p>
              {err && <p className="hint" style={{ color: "var(--danger)" }}>{err}</p>}
            </>
          )}
        </div>
        <div className="form-grid">
          {field("name", "প্রতিষ্ঠানের নাম", "col-6", { required: true, placeholder: "যেমন: ওয়াহীদিয়া প্রকাশনী" })}
          {field("name_en", "ইংরেজি নাম", "col-6", { placeholder: "Wahidiya Prokashoni" })}
          {field("tagline", "ট্যাগলাইন", "col-12", { placeholder: "যেমন: বিশুদ্ধ জ্ঞানের পরিবেশক" })}
          <div className="field col-12">
            <label htmlFor="org_address">ঠিকানা</label>
            <textarea className="textarea" id="org_address" name="address" rows={2} defaultValue={v("address")} readOnly={readOnly} />
          </div>
          {field("phone", "ফোন", "col-4", { type: "tel", placeholder: "01XXXXXXXXX" })}
          {field("email", "ইমেইল", "col-4", { type: "email" })}
          {field("website", "ওয়েবসাইট / ফেসবুক পেজ", "col-4")}
          {field("trade_license", "ট্রেড লাইসেন্স নং", "col-6")}
          {field("bin", "BIN / ভ্যাট নিবন্ধন নং", "col-6")}
          <div className="field col-12">
            <label htmlFor="org_invoice_note">চালানের নিচের নোট</label>
            <textarea className="textarea" id="org_invoice_note" name="invoice_note" rows={2} defaultValue={v("invoice_note")} readOnly={readOnly}
              placeholder="যেমন: বিক্রীত বই ফেরতযোগ্য নয়। মূল্য পরিশোধ: বিকাশ 01XXXXXXXXX (মার্চেন্ট)" />
            <p className="hint">প্রতিটি প্রিন্ট করা চালানের নিচে ছাপা হবে।</p>
          </div>
          {!readOnly && <div className="col-12 form-actions"><button className="btn btn-primary" type="submit">প্রোফাইল সেভ করুন</button></div>}
        </div>
      </div>
    </ActionForm>
  );
}

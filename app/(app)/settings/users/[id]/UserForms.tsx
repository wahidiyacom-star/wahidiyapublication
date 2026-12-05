"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Icon } from "@/components/Icon";
import type { FormState } from "@/lib/constants";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

export function UserEditForm({ action, user, self }: {
  action: Action;
  user: { name: string; email: string; role: "admin" | "staff"; active: boolean };
  self: boolean;
}) {
  const [showPw, setShowPw] = useState(false);
  return (
    <ActionForm action={action}>
      <div className="card-body form-grid">
        <div className="field col-6">
          <label htmlFor="ue_name">নাম<span className="req">*</span></label>
          <input className="input" id="ue_name" name="name" required defaultValue={user.name} maxLength={80} />
        </div>
        <div className="field col-6">
          <label htmlFor="ue_email">ইমেইল (লগইন)<span className="req">*</span></label>
          <input className="input" id="ue_email" name="email" type="email" required defaultValue={user.email} autoComplete="off" />
        </div>
        <div className="field col-6">
          <label htmlFor="ue_role">ভূমিকা</label>
          <select className="select" id="ue_role" name="role" defaultValue={user.role} disabled={self}>
            <option value="staff">স্টাফ</option>
            <option value="admin">অ্যাডমিন</option>
          </select>
          {/* নিষ্ক্রিয় select ফর্মে যায় না — নিজের ভূমিকা অপরিবর্তিত পাঠানো */}
          {self && <input type="hidden" name="role" value={user.role} />}
          {self && <p className="hint">নিজের ভূমিকা নিজে বদলানো যায় না।</p>}
        </div>
        <div className="field col-6">
          <label>অ্যাক্সেস</label>
          <label className="check" style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 40 }}>
            <input type="checkbox" name="active" defaultChecked={user.active} disabled={self} />
            <span>অ্যাক্সেস চালু (লগইন করতে পারবেন)</span>
          </label>
          {self && <input type="hidden" name="active" value="1" />}
        </div>
        <div className="field col-12">
          {showPw ? (
            <>
              <label htmlFor="ue_pw">নতুন পাসওয়ার্ড</label>
              <input className="input" id="ue_pw" name="password" type="text" minLength={8} autoComplete="new-password" placeholder="অন্তত ৮ অক্ষর" />
              <p className="hint">সেভ করলে পুরনো পাসওয়ার্ড আর চলবে না{self ? "" : " এবং তাঁর সব ডিভাইস থেকে লগআউট হবে"}। খালি রাখলে বদলাবে না।</p>
            </>
          ) : (
            <button type="button" className="btn btn-sm" onClick={() => setShowPw(true)}><Icon name="shield" size={14} />পাসওয়ার্ড রিসেট করুন</button>
          )}
        </div>
      </div>
      <div className="card-foot form-actions">
        <Link className="btn btn-ghost" href="/settings">ফিরে যান</Link>
        <button className="btn btn-primary" type="submit">সেভ করুন</button>
      </div>
    </ActionForm>
  );
}

export function DeleteUserForm({ action, name }: { action: Action; name: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  if (!open) return <button type="button" className="btn btn-danger" onClick={() => setOpen(true)}><Icon name="trash" size={16} />ব্যবহারকারী মুছুন</button>;
  return (
    <ActionForm action={action}>
      <div className="stack" style={{ gap: 10, maxWidth: 420 }}>
        <div className="field">
          <label htmlFor="ud_confirm">নিশ্চিত করতে নামটি হুবহু লিখুন: <b>{name}</b></label>
          <input className="input" id="ud_confirm" name="confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-danger" disabled={typed.trim() !== name.trim()}>স্থায়ীভাবে মুছুন</button>
          <button type="button" className="btn btn-ghost" onClick={() => { setOpen(false); setTyped(""); }}>না</button>
        </div>
      </div>
    </ActionForm>
  );
}

"use client";

import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Icon } from "@/components/Icon";
import type { FormState } from "@/lib/constants";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

export function CategoryAddForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnOk>
      <div className="toolbar" style={{ padding: 0 }}>
        <div className="grow"><input className="input" name="name" maxLength={60} required placeholder="নতুন খাতের নাম, যেমন: ওয়েবসাইট ও সফটওয়্যার" aria-label="নতুন খাতের নাম" /></div>
        <button className="btn btn-primary" type="submit"><Icon name="plus" size={16} />খাত যোগ করুন</button>
      </div>
    </ActionForm>
  );
}

export function CategoryRenameForm({ action, name }: { action: Action; name: string }) {
  const [edit, setEdit] = useState(false);
  if (!edit) {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <span className="title">{name}</span>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEdit(true)} aria-label="নাম বদলান"><Icon name="edit" size={14} /></button>
      </span>
    );
  }
  return (
    <ActionForm action={async (s, f) => { const r = await action(s, f); if (r.ok) setEdit(false); return r; }}>
      <div style={{ display: "flex", gap: 6 }}>
        <input className="input" name="name" defaultValue={name} maxLength={60} required autoFocus aria-label="খাতের নাম" />
        <button className="btn btn-sm btn-primary" type="submit">সেভ</button>
        <button className="btn btn-sm btn-ghost" type="button" onClick={() => setEdit(false)}>বাতিল</button>
      </div>
    </ActionForm>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/Icon";
import { PARTY_KINDS } from "@/lib/constants";

export type PickParty = { id: number; name: string; kind: string; phone?: string | null };

/** বাংলা সংখ্যা → ইংরেজি, শুধু অঙ্ক রাখা; ৮৮/+৮৮ উপসর্গ বাদ — যাতে 01711…, ০১৭১১…, +8801711… সব মেলে */
const BN = "০১২৩৪৫৬৭৮৯";
export function digits(s: string) {
  const d = s.replace(/[০-৯]/g, (c) => String(BN.indexOf(c))).replace(/\D/g, "");
  return d.startsWith("880") ? d.slice(2) : d.startsWith("88") && d.length > 11 ? d.slice(2) : d;
}

/**
 * পার্টি / কাস্টমার খোঁজা ও বেছে নেওয়া — নাম বা মোবাইল নম্বর লিখে।
 * ↑ ↓ দিয়ে সরানো, Enter দিয়ে বাছাই, Esc দিয়ে বন্ধ। name দিলে hidden input-এ id যায় (সার্ভার ফর্মের জন্য)।
 */
export function PartyPicker<T extends PickParty>({
  parties, value, onChange, id, name, required, noneLabel, placeholder = "নাম বা মোবাইল নম্বর লিখে খুঁজুন…", meta,
}: {
  parties: T[]; value: number; onChange: (id: number) => void;
  id?: string; name?: string; required?: boolean;
  /** দিলে "নির্দিষ্ট নয়" বাছাইয়ের সুযোগ থাকে */
  noneLabel?: string; placeholder?: string;
  /** তালিকার ডান পাশে বাড়তি তথ্য (যেমন বকেয়া) */
  meta?: (p: T) => string;
}) {
  const selected = parties.find((p) => p.id === value);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = `${id ?? "party"}-list`;

  // বাইরে থেকে value বদলালে খোঁজার লেখা মুছে যাবে
  useEffect(() => { if (!editing) setQ(""); }, [value, editing]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return parties.slice(0, 50);
    const d = digits(s);
    const words = s.split(/\s+/);
    return parties.filter((p) => {
      const nm = p.name.toLowerCase();
      if (words.every((w) => nm.includes(w))) return true;
      return d.length >= 3 && !!p.phone && digits(p.phone).includes(d);
    }).slice(0, 50);
  }, [q, parties]);

  const items: (T | null)[] = noneLabel && !q.trim() ? [null, ...results] : results;

  function pick(p: T | null) {
    onChange(p ? p.id : 0);
    setQ(""); setEditing(false); setOpen(false); setActive(0);
    inputRef.current?.blur();
  }
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { if (open && items[active] !== undefined) { e.preventDefault(); pick(items[active]); } }
    else if (e.key === "Escape") { setOpen(false); setEditing(false); setQ(""); }
  }

  const shown = editing ? q : selected ? `${selected.name}${selected.phone ? ` · ${selected.phone}` : ""}` : "";

  return (
    <div className="combo">
      {name && <input type="hidden" name={name} value={value || ""} />}
      <div className="input-icon">
        <Icon name="search" size={16} />
        <input
          ref={inputRef} id={id} className="input" value={shown} placeholder={selected ? "" : placeholder}
          role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" autoComplete="off"
          required={required && !value} inputMode="search"
          onChange={(e) => { setEditing(true); setQ(e.target.value); setOpen(true); setActive(0); }}
          onFocus={(e) => { setEditing(true); setQ(""); setOpen(true); setActive(0); e.target.select(); }}
          onBlur={() => setTimeout(() => { setOpen(false); setEditing(false); setQ(""); }, 150)}
          onKeyDown={onKey}
        />
      </div>
      {open && (
        <ul className="combo-list" id={listId} role="listbox">
          {items.length === 0 ? <li aria-disabled>কেউ মেলেনি — নাম বা নম্বর আবার দেখুন</li> : items.map((p, i) => (
            <li key={p ? p.id : "none"} role="option" aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(p); }} onMouseEnter={() => setActive(i)}>
              {p ? (
                <>
                  <span>
                    <span className="t">{p.name}</span><br />
                    <span className="m">{[p.phone, PARTY_KINDS[p.kind]].filter(Boolean).join(" · ")}</span>
                  </span>
                  {meta && <span className="m">{meta(p)}</span>}
                </>
              ) : <span className="muted">{noneLabel}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** তালিকার ফিল্টারে (GET ফর্ম) — বাছাই করলেই ফর্ম জমা হয় */
export function PartyFilter({ parties, defaultValue }: { parties: PickParty[]; defaultValue: number }) {
  const [v, setV] = useState(defaultValue);
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} style={{ minWidth: 220 }}>
      <PartyPicker parties={parties} value={v} name="party" noneLabel="সব পার্টি" placeholder="পার্টি: নাম / মোবাইল"
        onChange={(id) => { setV(id); setTimeout(() => ref.current?.closest("form")?.requestSubmit(), 0); }} />
    </div>
  );
}

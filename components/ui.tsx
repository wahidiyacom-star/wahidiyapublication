import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { DOC_TYPES, isDocType } from "@/lib/constants";
import { num, tk } from "@/lib/format";

export function PageHeader({
  title, sub, crumbs, actions,
}: { title: ReactNode; sub?: ReactNode; crumbs?: { href: string; label: string }[]; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {crumbs && (
          <nav className="crumbs" aria-label="অবস্থান">
            {crumbs.map((c) => (
              <span key={c.href} style={{ display: "contents" }}>
                <Link href={c.href}>{c.label}</Link><span aria-hidden>/</span>
              </span>
            ))}
          </nav>
        )}
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function TypeBadge({ type }: { type: string }) {
  const t = isDocType(type) ? DOC_TYPES[type] : null;
  return <span className={`badge tone-${t?.tone ?? "neutral"}`}>{t?.short ?? type}</span>;
}

/** চালানের পরিশোধ অবস্থা: পরিশোধিত / আংশিক / বাকি */
export function PayBadge({ d }: { d: { status: string; on_account: boolean; due: number | null; amount: number; type: string } }) {
  if (d.status === "void" || !d.on_account || (d.type !== "dispatch" && d.type !== "receive") || !(d.amount > 0)) return <span className="muted">—</span>;
  const due = d.due ?? 0;
  if (due <= 0.004) return <span className="badge tone-ok">পরিশোধিত</span>;
  if (due < d.amount - 0.004) return <span className="badge tone-warn">আংশিক · {tk(due)}</span>;
  return <span className="badge tone-danger">বাকি</span>;
}

export function StockBadge({ qty, reorder }: { qty: number; reorder: number }) {
  if (qty <= 0) return <span className="badge tone-danger">স্টক শেষ</span>;
  if (reorder > 0 && qty <= reorder) return <span className="badge tone-warn">কম স্টক</span>;
  return <span className="badge tone-in">পর্যাপ্ত</span>;
}

export function Empty({ icon = "file", title, children, action }: { icon?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="ic"><Icon name={icon} size={22} /></div>
      <b>{title}</b>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/** পেজিনেশন: বর্তমান ফিল্টার রেখে ?page= বদলায় */
export function Pager({ base, params, page, total, size }: {
  base: string; params: Record<string, string>; page: number; total: number; size: number;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  const href = (p: number) => {
    const q = new URLSearchParams({ ...params, page: String(p) });
    for (const [k, v] of [...q.entries()]) if (!v) q.delete(k);
    return `${base}?${q.toString()}`;
  };
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  return (
    <div className="pager">
      <span>{num(from)}–{num(Math.min(page * size, total))} / মোট {num(total)}</span>
      <div className="actions">
        {page > 1 ? <Link className="btn btn-sm" href={href(page - 1)}>← আগের</Link> : <span className="btn btn-sm" aria-disabled style={{ opacity: .45 }}>← আগের</span>}
        {page < pages ? <Link className="btn btn-sm" href={href(page + 1)}>পরের →</Link> : <span className="btn btn-sm" aria-disabled style={{ opacity: .45 }}>পরের →</span>}
      </div>
    </div>
  );
}

export function Field({ label, name, required, hint, children, col = "col-6" }: {
  label: string; name: string; required?: boolean; hint?: string; children: ReactNode; col?: string;
}) {
  return (
    <div className={`field ${col}`}>
      <label htmlFor={name}>{label}{required && <span className="req" aria-hidden>*</span>}</label>
      {children}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

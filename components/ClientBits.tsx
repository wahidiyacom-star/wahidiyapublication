"use client";

import type { ReactNode, SelectHTMLAttributes } from "react";
import { Icon } from "./Icon";

export function PrintButton() {
  return (
    <button type="button" className="btn" onClick={() => window.print()}>
      <Icon name="printer" size={16} /> প্রিন্ট / PDF
    </button>
  );
}

/** ফিল্টার বদলালেই ফর্ম সাবমিট (GET) হয় */
export function AutoSubmitSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}

/** ধ্বংসাত্মক কাজের আগে নিশ্চিতকরণ চাওয়া সাবমিট বাটন */
export function ConfirmButton({ message, className = "btn btn-danger", children }: {
  message: string; className?: string; children: ReactNode;
}) {
  return (
    <button type="submit" className={className} onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>
      {children}
    </button>
  );
}

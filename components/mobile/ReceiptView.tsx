"use client";

import { ShareInvoice } from "@/components/ShareInvoice";
import { balanceLabel } from "@/lib/constants";
import { date, price, tk } from "@/lib/format";
import type { OrgInfo, PaymentItem } from "./api";

/**
 * মোবাইলে আদায়/পরিশোধের রসিদ — আগের বকেয়া → গৃহীত → বকেয়া রইল।
 * "WhatsApp-এ পাঠান" চাপলে রসিদটি ছবি হয়ে শেয়ার-শিটে খোলে (ওয়েবের চালানের মতোই)।
 */
export function ReceiptView({ r, org, onClose }: { r: PaymentItem; org: OrgInfo | null; onClose?: () => void }) {
  const isIn = r.direction === "in";
  const title = isIn ? "টাকা প্রাপ্তির রসিদ" : "পরিশোধ ভাউচার";
  const dueWord = isIn ? "বকেয়া" : "দেনা";
  // আদায়ে পার্টির পাওনা, পরিশোধে আমাদের দেনা — দুটোই ধনাত্মক দেখায়
  const owe = (b: number | undefined) => (b === undefined ? undefined : isIn ? b : -b);
  const before = owe(r.balance_before);
  const after = owe(r.balance_after ?? r.party_balance_now);
  const now = r.balance_now ?? r.party_balance_now;
  const orgName = org?.name || "আত-তুরাস ফাউন্ডেশন";
  const contact = [org?.phone && `ফোন: ${org.phone}`, org?.email].filter(Boolean).join(" · ");
  const shareText = `${orgName} — ${title} ${r.pay_no}, তারিখ ${date(r.pay_date)}: ${isIn ? "গৃহীত" : "প্রদত্ত"} ${tk(r.amount)}`
    + `${r.waiver ? `, মওকুফ ${tk(r.waiver)}` : ""}${r.doc_no ? ` (চালান ${r.doc_no})` : ""}`
    + `${after !== undefined ? `। ${after > 0.004 ? `${dueWord} রইল ${tk(after)}` : "সম্পূর্ণ পরিশোধিত"}` : ""}`;
  const elId = `receipt-${r.id}`;

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="no-print" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-start" }}>
        <ShareInvoice targetId={elId} fileName={r.pay_no} phone={r.party_phone} text={shareText} />
        <button type="button" className="btn" onClick={() => window.print()}>প্রিন্ট</button>
        {onClose && <button type="button" className="btn btn-ghost" onClick={onClose}>বন্ধ</button>}
      </div>

      <article className="card invoice" id={elId} style={{ padding: 18 }}>
        <header style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", borderBottom: "2px solid var(--text)", paddingBottom: 10 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/app-logo.png" alt="" style={{ width: 42, height: 42, objectFit: "contain" }}
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 17 }}>{orgName}</div>
              {org?.address && <div className="small muted" style={{ whiteSpace: "pre-line" }}>{org.address}</div>}
              {contact && <div className="small muted">{contact}</div>}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontWeight: 700 }}>{title}</div>
            <div className="mono">{r.pay_no}</div>
            <div className="small muted">তারিখ: {date(r.pay_date)}</div>
          </div>
        </header>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 12, fontSize: 14 }}>
          <div>
            <div className="small muted">{isIn ? "যার কাছ থেকে গৃহীত" : "যাকে প্রদত্ত"}</div>
            <div style={{ fontWeight: 600 }}>{r.party_name ?? r.party}</div>
            {r.party_address && <div className="small">{r.party_address}</div>}
            {r.party_phone && <div className="small">{r.party_phone}</div>}
          </div>
          <div>
            <div className="small muted">মাধ্যম</div>
            <div style={{ fontWeight: 600 }}>{r.method_label}</div>
            {r.reference && <div className="small mono">{r.reference}</div>}
            {r.doc_no && (
              <>
                <div className="small muted" style={{ marginTop: 6 }}>{r.with_doc ? "চালান" : "যে চালানের বাকি"}</div>
                <div className="mono">{r.doc_no}</div>
              </>
            )}
          </div>
        </div>

        <div className="invoice-sum" style={{ width: "100%", marginTop: 14 }}>
          {before !== undefined && (
            <div><span>আগের {dueWord}</span><span>{before < -0.004 ? `অগ্রিম ${price(-before)}` : price(Math.max(0, before))}</span></div>
          )}
          <div style={{ fontWeight: 700, fontSize: 16 }}><span>{isIn ? "গৃহীত টাকা" : "প্রদত্ত টাকা"}</span><span>{price(r.amount)}</span></div>
          {r.waiver > 0 && <div><span>মওকুফ</span><span>{price(r.waiver)}</span></div>}
          {after !== undefined && (
            <div className="grand">
              <span>{after < -0.004 ? "অগ্রিম জমা" : `${dueWord} রইল`}</span>
              <span>{Math.abs(after) > 0.004 ? price(Math.abs(after)) : "৳0 — সম্পূর্ণ পরিশোধিত"}</span>
            </div>
          )}
          {r.doc_no && r.doc_due_now != null && (
            <div className="small"><span>চালান {r.doc_no}-এ এখন বাকি</span><span>{price(r.doc_due_now)}</span></div>
          )}
          {now !== undefined && r.balance_after !== undefined && Math.abs(now - r.balance_after) > 0.004 && (
            <div className="small"><span>আজ পর্যন্ত পার্টির {balanceLabel(now)}</span><span>{price(Math.abs(now))}</span></div>
          )}
        </div>
        {r.note && <p className="small" style={{ marginTop: 10 }}><span className="muted">নোট: </span>{r.note}</p>}
      </article>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";

/** বাংলাদেশি নম্বরকে WhatsApp-এর আন্তর্জাতিক রূপে (01XXXXXXXXX → 8801XXXXXXXXX) */
function waNumber(phone?: string | null) {
  const d = (phone ?? "").replace(/\D/g, "");
  if (/^01\d{9}$/.test(d)) return `88${d}`;
  if (/^8801\d{9}$/.test(d)) return d;
  if (/^1\d{9}$/.test(d)) return `880${d}`;
  return d.length >= 10 ? d : "";
}

/**
 * চালানের কার্ডটিকে PNG ছবি বানিয়ে শেয়ার করে।
 * মোবাইলে (এবং Windows/Mac-এর নতুন ব্রাউজারে) সরাসরি শেয়ার-শিট খোলে — সেখান থেকে WhatsApp বেছে নিলেই ছবি চলে যায়।
 * যেখানে ফাইল শেয়ার চলে না, সেখানে ছবি ডাউনলোড হয় আর WhatsApp খুলে যায় (ছবিটি সংযুক্ত করে দিতে হয়)।
 */
export function ShareInvoice({ targetId, fileName, text, phone }: {
  targetId: string; fileName: string; text: string; phone?: string | null;
}) {
  const [busy, setBusy] = useState<"" | "share" | "download" | "copy">("");
  const [msg, setMsg] = useState("");
  // সার্ভারে window নেই, তাই ব্রাউজারে লোড হওয়ার পর ঠিক করা হয়
  const [canCopy, setCanCopy] = useState(false);
  useEffect(() => setCanCopy("ClipboardItem" in window && !!navigator.clipboard?.write), []);

  async function makeBlob(): Promise<Blob> {
    const node = document.getElementById(targetId);
    if (!node) throw new Error("invoice not found");
    node.classList.add("capture");
    try {
      const { toBlob } = await import("html-to-image");
      const blob = await toBlob(node, {
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        cacheBust: true,
        filter: (n) => !(n instanceof HTMLElement && n.classList.contains("no-capture")),
      });
      if (!blob) throw new Error("empty image");
      return blob;
    } finally {
      node.classList.remove("capture");
    }
  }

  function download(blob: Blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function run(kind: "share" | "download" | "copy") {
    setBusy(kind);
    setMsg("");
    try {
      const blob = await makeBlob();
      if (kind === "download") {
        download(blob);
      } else if (kind === "copy") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        setMsg("ছবি কপি হয়েছে — WhatsApp-এর চ্যাটে Ctrl+V চাপুন।");
      } else {
        const file = new File([blob], `${fileName}.png`, { type: "image/png" });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], text, title: fileName });
        } else {
          download(blob);
          const n = waNumber(phone);
          window.open(`https://wa.me/${n}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
          setMsg("ছবিটি ডাউনলোড হয়েছে এবং WhatsApp খুলেছে — চ্যাটে ছবিটি সংযুক্ত করে পাঠান।");
        }
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setMsg("ছবি তৈরি করা যায়নি। আবার চেষ্টা করুন।");
    } finally {
      setBusy("");
    }
  }


  return (
    <div className="share-box">
      <button type="button" className="btn btn-wa" onClick={() => run("share")} disabled={!!busy}>
        <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
        </svg>
        {busy === "share" ? "ছবি তৈরি হচ্ছে…" : "WhatsApp-এ পাঠান"}
      </button>
      <button type="button" className="btn" onClick={() => run("download")} disabled={!!busy} title="PNG ছবি ডাউনলোড">
        <Icon name="download" size={16} />{busy === "download" ? "…" : "ছবি"}
      </button>
      {canCopy && (
        <button type="button" className="btn" onClick={() => run("copy")} disabled={!!busy} title="ছবি কপি (WhatsApp Web-এ পেস্ট করার জন্য)">
          {busy === "copy" ? "…" : "কপি"}
        </button>
      )}
      {msg && <p className="share-msg" role="status">{msg}</p>}
    </div>
  );
}

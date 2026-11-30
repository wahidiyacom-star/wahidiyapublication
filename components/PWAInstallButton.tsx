"use client";

import { useState } from "react";
import { Icon } from "./Icon";
import { usePWAInstall } from "./usePWAInstall";

export function PWAInstallButton({ variant = "sidebar" }: { variant?: "sidebar" | "inline" }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={variant === "sidebar" ? "btn btn-sm btn-primary btn-block" : "btn btn-sm"}
        style={variant === "sidebar" ? { marginBottom: 10 } : undefined}
      >
        <Icon name="download" size={15} />
        মোবাইল অ্যাপ ইনস্টল
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={variant === "sidebar" ? "btn btn-sm btn-block" : "btn btn-sm btn-ghost"}
          style={variant === "sidebar" ? { marginBottom: 10 } : undefined}
        >
          <Icon name="download" size={15} />
          আইফোনে ইনস্টল
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 60,
              background: "rgb(0 0 0 / 0.55)",
              display: "grid",
              placeItems: "center",
              padding: 16,
            }}
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="card"
              style={{ width: "min(380px, 100%)", padding: 20 }}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 style={{ marginBottom: 10 }}>iPhone / iPad-এ অ্যাপ ইনস্টল</h3>
              <p className="small" style={{ color: "var(--text-2)", lineHeight: 1.7 }}>
                ১. Safari ব্রাউজারের নিচের <b>Share</b> বাটনে ট্যাপ করুন।<br />
                ২. নিচে স্ক্রল করে <b>Add to Home Screen</b> বেছে নিন।<br />
                ৩. উপরে <b>Add</b> চাপলে হোম স্ক্রিনে অ্যাপ আইকন চলে আসবে।
              </p>
              <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end" }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowIOSGuide(false)}>
                  বুঝেছি
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

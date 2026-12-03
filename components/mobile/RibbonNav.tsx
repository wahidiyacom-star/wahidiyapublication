"use client";

import { Icon } from "@/components/Icon";
import { PWAInstallButton } from "@/components/PWAInstallButton";
import type { ApiUser, OrgInfo } from "./api";
import type { NavTarget } from "./ScreensPrimary";

export type MobPalette = "emerald" | "indigo" | "terracotta" | "ocean" | "plum";
export type MobThemeMode = "light" | "dark";

export const MOB_PALETTES: { id: MobPalette; label: string; color: string }[] = [
  { id: "emerald", label: "সবুজ", color: "#0b5d4b" },
  { id: "indigo", label: "নীল", color: "#2e3a8c" },
  { id: "terracotta", label: "টেরাকোটা", color: "#a8442a" },
  { id: "ocean", label: "সাগর", color: "#0d5c75" },
  { id: "plum", label: "জাম", color: "#6b2d5c" },
];

type RibbonTab = {
  id: NavTarget["tab"];
  label: string;
  icon: string;
  target: NavTarget;
};

const RIBBON_TABS: RibbonTab[] = [
  { id: "home", label: "হোম", icon: "dashboard", target: { tab: "home" } },
  { id: "books", label: "বই", icon: "book", target: { tab: "books" } },
  { id: "pos", label: "বিক্রি", icon: "send", target: { tab: "pos", type: "dispatch" } },
  { id: "parties", label: "পার্টি", icon: "users", target: { tab: "parties" } },
  { id: "payments", label: "আদায়", icon: "wallet", target: { tab: "payments", dir: "in" } },
];

export function RibbonBottomNav({
  activeTab,
  onNavigate,
}: {
  activeTab: NavTarget["tab"];
  onNavigate: (target: NavTarget) => void;
}) {
  return (
    <nav className="mob-ribbon-nav no-print" aria-label="প্রধান নেভিগেশন">
      <div className="mob-ribbon-bar" aria-hidden="true" />
      <div className="mob-ribbon-row">
        {RIBBON_TABS.map((t) => {
          const isSelected = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className={`mob-ribbon-btn ${isSelected ? "is-active" : ""}`}
              aria-current={isSelected ? "page" : undefined}
              onClick={() => onNavigate(t.target)}
            >
              {isSelected && (
                <svg
                  className="mob-ribbon-svg"
                  viewBox="0 0 100 72"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id={`rib-${t.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="var(--ribbon-top)" />
                      <stop offset="100%" stopColor="var(--ribbon-bottom)" />
                    </linearGradient>
                  </defs>
                  {/* ডানদিকের ভাঁজ করা কোণ (বাঁকের পেছনে) */}
                  <path d="M90 1 L98 5 L92 12 Z" fill="var(--ribbon-fold)" />
                  {/* রিবনের নিচে হালকা ছায়া */}
                  <path
                    d="M14 4 L86 4 Q93 4 91 11 L85 65 Q84 71 77 71 L13 71 Q6 71 7 64 L8 10 Q8 4 14 4 Z"
                    fill="rgb(0 0 0 / 0.16)"
                    transform="translate(0, 2)"
                  />
                  {/* মূল ৩ডি তির্যক গ্রেডিয়েন্ট রিবন */}
                  <path
                    d="M14 2 L86 2 Q93 2 91 9 L85 63 Q84 69 77 69 L13 69 Q6 69 7 62 L8 8 Q8 2 14 2 Z"
                    fill={`url(#rib-${t.id})`}
                  />
                </svg>
              )}
              <span className="mob-ribbon-content">
                <Icon name={t.icon} size={isSelected ? 22 : 20} />
                <span>{t.label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function MobileDrawer({
  open,
  onClose,
  user,
  org,
  nav,
  themeMode,
  palette,
  onToggleTheme,
  onSelectPalette,
  onNavigate,
  onLogout,
}: {
  open: boolean;
  onClose: () => void;
  user: ApiUser;
  org: OrgInfo | null;
  nav: NavTarget;
  themeMode: MobThemeMode;
  palette: MobPalette;
  onToggleTheme: () => void;
  onSelectPalette: (p: MobPalette) => void;
  onNavigate: (t: NavTarget) => void;
  onLogout: () => void;
}) {
  if (!open) return null;

  const isNavActive = (tab: NavTarget["tab"], type?: "dispatch" | "gift") => {
    if (nav.tab !== tab) return false;
    if (nav.tab === "pos" && type) return (nav.type ?? "dispatch") === type;
    return true;
  };

  return (
    <div className="mob-drawer-backdrop no-print" onClick={onClose}>
      <aside className="mob-drawer" onClick={(e) => e.stopPropagation()} aria-label="অ্যাপ মেনু">
        <div className="mob-drawer-head">
          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
            <div className="mob-drawer-logo">
              <img src="/app-logo.png" alt="আত-তুরাস ফাউন্ডেশন" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="mob-drawer-brand">{org?.name || "আত-তুরাস ফাউন্ডেশন"}</div>
              <div className="mob-drawer-user">{user.name}</div>
              <div className="mob-drawer-email">{user.email}</div>
            </div>
          </div>
          <button type="button" className="mob-hit" onClick={onClose} aria-label="মেনু বন্ধ করুন">
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="mob-drawer-body">
          <div className="mob-drawer-section">
            <div className="mob-drawer-label">প্রধান বিভাগ</div>
            <button type="button" className={`mob-drawer-item ${isNavActive("home") ? "is-active" : ""}`} onClick={() => onNavigate({ tab: "home" })}>
              <Icon name="dashboard" size={18} /><span>ড্যাশবোর্ড</span>
            </button>
            <button type="button" className={`mob-drawer-item ${isNavActive("books") ? "is-active" : ""}`} onClick={() => onNavigate({ tab: "books" })}>
              <Icon name="book" size={18} /><span>বই ও স্টক</span>
            </button>
            <button type="button" className={`mob-drawer-item ${isNavActive("pos", "dispatch") ? "is-active" : ""}`} onClick={() => onNavigate({ tab: "pos", type: "dispatch" })}>
              <Icon name="send" size={18} /><span>নতুন বিক্রয় চালান</span>
            </button>
            <button type="button" className={`mob-drawer-item ${isNavActive("pos", "gift") ? "is-active" : ""}`} onClick={() => onNavigate({ tab: "pos", type: "gift" })}>
              <Icon name="gift" size={18} /><span>উপহার / সৌজন্য চালান</span>
            </button>
            <button type="button" className={`mob-drawer-item ${isNavActive("invoices") ? "is-active" : ""}`} onClick={() => onNavigate({ tab: "invoices" })}>
              <Icon name="file" size={18} /><span>সব চালান ও রসিদ</span>
            </button>
          </div>

          <div className="mob-drawer-divider" />

          <div className="mob-drawer-section">
            <div className="mob-drawer-label">পার্টি ও হিসাব</div>
            <button type="button" className={`mob-drawer-item ${isNavActive("parties") ? "is-active" : ""}`} onClick={() => onNavigate({ tab: "parties" })}>
              <Icon name="users" size={18} /><span>পার্টি ও খতিয়ান</span>
            </button>
            <button type="button" className={`mob-drawer-item ${isNavActive("payments") ? "is-active" : ""}`} onClick={() => onNavigate({ tab: "payments", dir: "in" })}>
              <Icon name="wallet" size={18} /><span>আদায় ও পরিশোধ</span>
            </button>
            <button type="button" className={`mob-drawer-item ${isNavActive("dues") ? "is-active" : ""}`} onClick={() => onNavigate({ tab: "dues" })}>
              <Icon name="receipt" size={18} /><span>বকেয়া ও দেনা তালিকা</span>
            </button>
            <button type="button" className={`mob-drawer-item ${isNavActive("expenses") ? "is-active" : ""}`} onClick={() => onNavigate({ tab: "expenses" })}>
              <Icon name="layers" size={18} /><span>খরচ (Expenses)</span>
            </button>
            <button type="button" className={`mob-drawer-item ${isNavActive("cashflow") ? "is-active" : ""}`} onClick={() => onNavigate({ tab: "cashflow" })}>
              <Icon name="trending" size={18} /><span>নগদ প্রবাহ বিবরণী</span>
            </button>
            <button type="button" className={`mob-drawer-item ${isNavActive("reports") ? "is-active" : ""}`} onClick={() => onNavigate({ tab: "reports" })}>
              <Icon name="chart" size={18} /><span>রিপোর্ট ও বিশ্লেষণ</span>
            </button>
          </div>

          <div className="mob-drawer-divider" />

          <div className="mob-drawer-section">
            <div className="mob-drawer-label">অ্যাপ থিম ও রঙ</div>
            <div className="mob-drawer-theme-row">
              <button type="button" className="btn btn-sm" style={{ flex: 1 }} onClick={onToggleTheme}>
                <Icon name={themeMode === "dark" ? "sun" : "moon"} size={15} />
                {themeMode === "dark" ? "হালকা মোড" : "ডার্ক মোড"}
              </button>
              <a className="btn btn-sm" style={{ flex: 1 }} href="/">
                <Icon name="arrow" size={15} />ওয়েব ভার্সন
              </a>
            </div>
            <div className="mob-swatches" role="group" aria-label="থিমের রঙ বাছাই করুন">
              {MOB_PALETTES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`mob-swatch ${palette === p.id ? "is-active" : ""}`}
                  style={{ "--swatch": p.color } as React.CSSProperties}
                  onClick={() => onSelectPalette(p.id)}
                  title={p.label}
                  aria-label={`${p.label} থিম`}
                >
                  {palette === p.id && <Icon name="check" size={14} />}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mob-drawer-foot">
          <PWAInstallButton variant="inline" />
          <button type="button" className="btn btn-sm btn-danger" onClick={onLogout}>
            <Icon name="logout" size={15} />লগআউট
          </button>
        </div>
      </aside>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { PWAInstallButton } from "@/components/PWAInstallButton";
import { createApiClient, type ApiUser, type DocumentDetail, type MetaInfo, type OrgInfo } from "./api";
import {
  MOB_PALETTES,
  MobileDrawer,
  RibbonBottomNav,
  type MobPalette,
  type MobThemeMode,
} from "./RibbonNav";
import { DuesScreen, PaymentsScreen, ReportsScreen } from "./ScreensFinance";
import { InvoicesScreen, POSScreen } from "./ScreensPOS";
import { BooksScreen, DashboardScreen, PartiesScreen, type NavTarget } from "./ScreensPrimary";
import { ExpensesScreen } from "./ExpensesScreen";
import { CashFlowScreen } from "./CashFlowScreen";

const TAB_TITLES: Record<NavTarget["tab"], string> = {
  home: "ড্যাশবোর্ড",
  books: "বই ও স্টক",
  pos: "নতুন বিক্রয় চালান",
  parties: "পার্টি ও হিসাব",
  invoices: "চালান ও বিস্তারিত",
  payments: "আদায় ও পরিশোধ",
  dues: "বকেয়া তালিকা",
  expenses: "খরচ",
  cashflow: "নগদ প্রবাহ",
  reports: "রিপোর্ট ও বিশ্লেষণ",
};

const VALID_PALETTES = new Set<MobPalette>(MOB_PALETTES.map((p) => p.id));

function normalizeBaseUrl(raw: string): string {
  const v = raw.trim().replace(/\/+$/, "");
  if (!v) return "/api/v1";
  if (v.startsWith("/")) return v;
  try {
    const u = new URL(v);
    if (u.protocol === "https:" || u.protocol === "http:") return u.toString().replace(/\/+$/, "");
  } catch {
    // invalid URL handled by caller
  }
  return "";
}

export function MobileApp() {
  // টোকেন কেবল মেমোরিতে সংরক্ষিত — কোনো ব্রাউজার স্টোরেজে রাখা হয় না
  const [baseUrl, setBaseUrl] = useState("/api/v1");
  const [baseInput, setBaseInput] = useState("/api/v1");
  const [showServerCfg, setShowServerCfg] = useState(false);

  const [themeMode, setThemeMode] = useState<MobThemeMode>("light");
  const [palette, setPalette] = useState<MobPalette>("emerald");

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<ApiUser | null>(null);
  const [org, setOrg] = useState<OrgInfo | null>(null);
  const [meta, setMeta] = useState<MetaInfo | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginErr, setLoginErr] = useState("");

  const [nav, setNav] = useState<NavTarget>({ tab: "home" });
  const [createdDoc, setCreatedDoc] = useState<DocumentDetail | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // অসংবেদনশীল ইউআই থিম ও প্যালেট পছন্দ সংরক্ষণ
  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem("mob_theme");
      if (savedTheme === "dark" || savedTheme === "light") {
        setThemeMode(savedTheme);
      } else if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
        setThemeMode("dark");
      }
      const savedPalette = localStorage.getItem("mob_palette") as MobPalette | null;
      if (savedPalette && VALID_PALETTES.has(savedPalette)) {
        setPalette(savedPalette);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeMode((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("mob_theme", next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const selectPalette = useCallback((next: MobPalette) => {
    setPalette(next);
    try {
      localStorage.setItem("mob_palette", next);
    } catch {
      // ignore
    }
  }, []);

  const handleUnauthorized = useCallback(() => {
    setToken(null);
    setUser(null);
    setOrg(null);
    setMeta(null);
    setCreatedDoc(null);
    setDrawerOpen(false);
    setLoginErr("সেশনের মেয়াদ শেষ হয়েছে — আবার লগইন করুন।");
  }, []);

  const api = useMemo(
    () => createApiClient(baseUrl, token, handleUnauthorized),
    [baseUrl, token, handleUnauthorized],
  );

  useEffect(() => {
    if (!token) return;
    let active = true;
    Promise.all([
      api.get<{ user: ApiUser; org: OrgInfo }>("/me"),
      api.get<MetaInfo>("/meta"),
    ])
      .then(([meRes, metaRes]) => {
        if (!active) return;
        setUser(meRes.user);
        setOrg(meRes.org);
        setMeta(metaRes);
      })
      .catch(() => {
        // 401 হলে handleUnauthorized নিজেই লগইনে ফেরত নেবে
      });
    return () => {
      active = false;
    };
  }, [api, token]);

  const navigate = useCallback((target: NavTarget) => {
    setCreatedDoc(null);
    setDrawerOpen(false);
    setNav(target);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr("");
    const normalized = normalizeBaseUrl(baseInput);
    if (!normalized) {
      setLoginErr("সঠিক সার্ভার ঠিকানা দিন (যেমন /api/v1 বা https://example.vercel.app/api/v1)");
      return;
    }
    setBaseUrl(normalized);
    setLoginBusy(true);
    try {
      const client = createApiClient(normalized, null, () => {});
      const res = await client.post<{ token: string; expires_at: string; user: ApiUser }>("/auth/login", {
        email: email.trim(),
        password,
      });
      setToken(res.token);
      setUser(res.user);
      setPassword("");
      setNav({ tab: "home" });
    } catch (err) {
      setLoginErr((err as Error).message || "লগইন করা যায়নি।");
    } finally {
      setLoginBusy(false);
    }
  };

  const logout = async () => {
    setDrawerOpen(false);
    try {
      await api.post("/auth/logout");
    } catch {
      // টোকেন ইতোমধ্যে অকার্যকর হতে পারে
    }
    setToken(null);
    setUser(null);
    setOrg(null);
    setMeta(null);
    setCreatedDoc(null);
    setLoginErr("");
  };

  if (!token || !user) {
    return (
      <div className="mob-root" data-theme={themeMode} data-palette={palette}>
        <div className="mob-auth-page">
          <div className="mob-auth-topbar">
            <span className="small muted" style={{ fontWeight: 600 }}>মোবাইল POS</span>
            <button
              type="button"
              className="mob-hit"
              onClick={toggleTheme}
              aria-label={themeMode === "dark" ? "হালকা মোড চালু করুন" : "ডার্ক মোড চালু করুন"}
              title={themeMode === "dark" ? "হালকা মোড" : "ডার্ক মোড"}
            >
              <Icon name={themeMode === "dark" ? "sun" : "moon"} size={19} />
            </button>
          </div>

          <div className="mob-auth-hero">
            <div className="mob-auth-logo">
              <img src="/app-logo.png" alt="আত-তুরাস ফাউন্ডেশন" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.25 }}>আত-তুরাস ফাউন্ডেশন</div>
              <div style={{ fontSize: 13, color: "rgb(255 255 255 / 0.88)", marginTop: 3 }}>
                প্রতিটি কপির হিসাব, এক জায়গায়
              </div>
            </div>
          </div>

          <div className="mob-auth-features">
            <div className="mob-auth-feat">
              <div className="ic"><Icon name="send" size={18} /></div>
              <div>
                <b>দ্রুত বিক্রয় ও উপহার চালান</b>
                <span>পার্টি অনুযায়ী স্বয়ংক্রিয় ছাড়, কুরিয়ার ও নগদ জমা</span>
              </div>
            </div>
            <div className="mob-auth-feat">
              <div className="ic"><Icon name="trending" size={18} /></div>
              <div>
                <b>লাইভ স্টক ও পার্টি খতিয়ান</b>
                <span>লোকেশনভিত্তিক মজুদ ও পাওনা-দেনার তাৎক্ষণিক হিসাব</span>
              </div>
            </div>
            <div className="mob-auth-feat">
              <div className="ic"><Icon name="shield" size={18} /></div>
              <div>
                <b>বকেয়া আদায় ও WhatsApp রসিদ</b>
                <span>এক ট্যাপে ছবি রসিদ তৈরি ও সরাসরি শেয়ার</span>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-body stack" style={{ gap: 14 }}>
              <div>
                <h1 style={{ fontSize: 20, margin: 0 }}>অ্যাকাউন্টে লগইন</h1>
                <p className="small muted" style={{ marginTop: 2 }}>আপনার ইমেইল ও পাসওয়ার্ড দিয়ে প্রবেশ করুন</p>
              </div>

              {loginErr && (
                <div className="alert alert-error" style={{ marginBottom: 0 }} role="alert">
                  <Icon name="alert" size={16} />
                  <span>{loginErr}</span>
                </div>
              )}

              <form className="stack" style={{ gap: 13 }} onSubmit={submitLogin}>
                <div className="field">
                  <label htmlFor="mob-email">ইমেইল</label>
                  <input
                    id="mob-email"
                    className="input"
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@example.com"
                  />
                </div>

                <div className="field">
                  <label htmlFor="mob-pass">পাসওয়ার্ড</label>
                  <input
                    id="mob-pass"
                    className="input"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>

                <div>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    style={{ paddingInline: 4 }}
                    onClick={() => setShowServerCfg((v) => !v)}
                  >
                    <Icon name="settings" size={14} />
                    {showServerCfg ? "সার্ভার ঠিকানা লুকান" : "অন্য সার্ভার / ডোমেইন ঠিকানা"}
                  </button>
                  {showServerCfg && (
                    <div className="field" style={{ marginTop: 8 }}>
                      <label htmlFor="mob-api">API Base URL</label>
                      <input
                        id="mob-api"
                        className="input input-sm mono"
                        value={baseInput}
                        onChange={(e) => setBaseInput(e.target.value)}
                        placeholder="https://your-app.vercel.app/api/v1"
                      />
                      <p className="hint">ডিফল্ট: /api/v1। অন্য লাইভ ডোমেইন থাকলে তার API ঠিকানা দিন।</p>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-block"
                  style={{ minHeight: 50, borderRadius: 16, fontSize: 15.5 }}
                  disabled={loginBusy}
                >
                  {loginBusy ? "যাচাই হচ্ছে..." : "লগইন করুন"}
                </button>
              </form>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
                <PWAInstallButton variant="inline" />
                <a className="small link" href="/login">ওয়েব লগইন →</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const pageTitle = nav.tab === "pos" && nav.type === "gift" ? "উপহার / সৌজন্য চালান" : TAB_TITLES[nav.tab];

  return (
    <div className="mob-root" data-theme={themeMode} data-palette={palette}>
      <div className="mob-wrap">
        <header className="mob-head no-print">
          <button
            type="button"
            className="mob-hit"
            onClick={() => setDrawerOpen(true)}
            aria-label="মেনু খুলুন"
            title="মেনু"
          >
            <Icon name="menu" size={21} />
          </button>
          <div className="title">
            <b>{pageTitle}</b>
            <span>{org?.name || "আত-তুরাস ফাউন্ডেশন"}</span>
          </div>
          <button
            type="button"
            className="mob-hit"
            onClick={toggleTheme}
            aria-label={themeMode === "dark" ? "হালকা মোড চালু করুন" : "ডার্ক মোড চালু করুন"}
            title={themeMode === "dark" ? "হালকা মোড" : "ডার্ক মোড"}
          >
            <Icon name={themeMode === "dark" ? "sun" : "moon"} size={19} />
          </button>
        </header>

        <main className="mob-main">
          {nav.tab === "home" && <DashboardScreen api={api} user={user} onNavigate={navigate} />}
          {nav.tab === "books" && <BooksScreen api={api} />}
          {nav.tab === "parties" && (
            <PartiesScreen api={api} meta={meta} initialPartyId={nav.partyId} onNavigate={navigate} />
          )}
          {nav.tab === "pos" && (
            <POSScreen
              api={api}
              initialType={nav.type ?? "dispatch"}
              initialPartyId={nav.partyId}
              onCreated={(doc) => {
                setCreatedDoc(doc);
                setNav({ tab: "invoices", docId: doc.id });
              }}
            />
          )}
          {nav.tab === "invoices" && (
            <InvoicesScreen
              api={api}
              user={user}
              org={org}
              initialDocId={nav.docId}
              initialDetail={createdDoc}
              onNavigate={navigate}
            />
          )}
          {nav.tab === "payments" && (
            <PaymentsScreen
              api={api}
              org={org}
              initialPartyId={nav.partyId}
              initialDir={nav.dir ?? "in"}
              initialDocId={nav.docId}
            />
          )}
          {nav.tab === "dues" && <DuesScreen api={api} onNavigate={navigate} />}
          {nav.tab === "expenses" && <ExpensesScreen api={api} isAdmin={user?.role === "admin"} />}
          {nav.tab === "cashflow" && <CashFlowScreen api={api} />}
          {nav.tab === "reports" && <ReportsScreen api={api} />}
        </main>

        <RibbonBottomNav activeTab={nav.tab} onNavigate={navigate} />

        <MobileDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          user={user}
          org={org}
          nav={nav}
          themeMode={themeMode}
          palette={palette}
          onToggleTheme={toggleTheme}
          onSelectPalette={selectPalette}
          onNavigate={navigate}
          onLogout={logout}
        />
      </div>
    </div>
  );
}

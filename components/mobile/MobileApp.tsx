"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { PWAInstallButton } from "@/components/PWAInstallButton";
import { createApiClient, type ApiUser, type DocumentDetail, type MetaInfo, type OrgInfo } from "./api";
import { DuesScreen, PaymentsScreen, ReportsScreen } from "./ScreensFinance";
import { InvoicesScreen, POSScreen } from "./ScreensPOS";
import { BooksScreen, DashboardScreen, PartiesScreen, type NavTarget } from "./ScreensPrimary";

const TAB_TITLES: Record<NavTarget["tab"], string> = {
  home: "ড্যাশবোর্ড",
  books: "বই ও স্টক",
  pos: "নতুন চালান",
  parties: "পার্টি ও খতিয়ান",
  invoices: "চালান ও বিস্তারিত",
  payments: "টাকা আদায় / পরিশোধ",
  dues: "বকেয়া তালিকা",
  reports: "রিপোর্ট ও স্টক",
};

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
  const [moreOpen, setMoreOpen] = useState(false);

  const handleUnauthorized = useCallback(() => {
    setToken(null);
    setUser(null);
    setOrg(null);
    setMeta(null);
    setCreatedDoc(null);
    setMoreOpen(false);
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
    setMoreOpen(false);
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
    setMoreOpen(false);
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
      <div className="mob-wrap" style={{ justifyContent: "center", padding: "24px 16px" }}>
        <div className="card card-body stack" style={{ gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div className="brand-mark has-logo" style={{ width: 46, height: 46, padding: 4 }}>
              <img src="/app-logo.png" alt="আত-তুরাস ফাউন্ডেশন" />
            </div>
            <div>
              <h1 style={{ fontSize: 20, margin: 0 }}>আত-তুরাস ফাউন্ডেশন</h1>
              <p className="small muted">মোবাইল স্টক ও POS অ্যাপ</p>
            </div>
          </div>

          {loginErr && (
            <div className="alert alert-error" role="alert">
              <Icon name="alert" size={16} />
              <span>{loginErr}</span>
            </div>
          )}

          <form className="stack" style={{ gap: 14 }} onSubmit={submitLogin}>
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
                  <p className="hint">ডিফল্ট: /api/v1 (এই সার্ভার)। Vercel-এ থাকলে আপনার লাইভ API লিংক দিন।</p>
                </div>
              )}
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={loginBusy}>
              {loginBusy ? "যাচাই হচ্ছে..." : "লগইন করুন"}
            </button>
          </form>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, paddingTop: 4, borderTop: "1px solid var(--border)" }}>
            <PWAInstallButton variant="inline" />
            <a className="small muted" href="/login">ডেস্কটপ / ওয়েব লগইন →</a>
          </div>
        </div>
      </div>
    );
  }

  const pageTitle = nav.tab === "pos" && nav.type === "gift" ? "উপহার চালান" : TAB_TITLES[nav.tab];
  const activeMore = nav.tab === "invoices" || nav.tab === "payments" || nav.tab === "dues" || nav.tab === "reports" || (nav.tab === "pos" && nav.type === "gift");

  return (
    <div className="mob-wrap">
      <header className="mob-head no-print">
        <div className="brand-mark has-logo" style={{ width: 34, height: 34, borderRadius: 8, padding: 3 }}>
          <img src="/app-logo.png" alt="" />
        </div>
        <div className="title">
          <b>{org?.name || "আত-তুরাস ফাউন্ডেশন"}</b>
          <span>{pageTitle} · {user.name} ({user.role === "admin" ? "অ্যাডমিন" : "স্টাফ"})</span>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          style={{ background: "rgb(255 255 255 / 0.12)", color: "#fff", borderColor: "rgb(255 255 255 / 0.2)" }}
          onClick={logout}
          title="লগআউট"
        >
          <Icon name="logout" size={15} />
        </button>
      </header>

      <main className="mob-main">
        {nav.tab === "home" && <DashboardScreen api={api} onNavigate={navigate} />}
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
          <PaymentsScreen api={api} org={org} initialPartyId={nav.partyId} initialDir={nav.dir ?? "in"} initialDocId={nav.docId} />
        )}
        {nav.tab === "dues" && <DuesScreen api={api} onNavigate={navigate} />}
        {nav.tab === "reports" && <ReportsScreen api={api} />}
      </main>

      <nav className="mob-nav no-print" aria-label="মোবাইল নেভিগেশন">
        <button
          type="button"
          aria-current={nav.tab === "home" ? "page" : undefined}
          onClick={() => navigate({ tab: "home" })}
        >
          <Icon name="dashboard" size={19} />
          <span>হোম</span>
        </button>
        <button
          type="button"
          aria-current={nav.tab === "books" ? "page" : undefined}
          onClick={() => navigate({ tab: "books" })}
        >
          <Icon name="book" size={19} />
          <span>বই</span>
        </button>
        <button
          type="button"
          aria-current={nav.tab === "pos" && nav.type !== "gift" ? "page" : undefined}
          onClick={() => navigate({ tab: "pos", type: "dispatch" })}
        >
          <Icon name="send" size={19} />
          <span>বিক্রি</span>
        </button>
        <button
          type="button"
          aria-current={nav.tab === "parties" ? "page" : undefined}
          onClick={() => navigate({ tab: "parties" })}
        >
          <Icon name="users" size={19} />
          <span>পার্টি</span>
        </button>
        <button
          type="button"
          aria-current={moreOpen || activeMore ? "page" : undefined}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <Icon name="menu" size={19} />
          <span>আরও</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="mob-sheet no-print" onClick={() => setMoreOpen(false)}>
          <div className="mob-sheet-box stack" style={{ gap: 10 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <b>সব মেনু</b>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setMoreOpen(false)}>
                <Icon name="x" size={16} />
              </button>
            </div>

            <div className="mob-actions">
              <button type="button" className="mob-act" onClick={() => navigate({ tab: "pos", type: "gift" })}>
                <span className="ic"><Icon name="gift" size={18} /></span>
                উপহার চালান
              </button>
              <button type="button" className="mob-act" onClick={() => navigate({ tab: "invoices" })}>
                <span className="ic"><Icon name="file" size={18} /></span>
                সব চালান
              </button>
              <button type="button" className="mob-act" onClick={() => navigate({ tab: "payments", dir: "in" })}>
                <span className="ic"><Icon name="wallet" size={18} /></span>
                আদায় / পরিশোধ
              </button>
              <button type="button" className="mob-act" onClick={() => navigate({ tab: "dues" })}>
                <span className="ic"><Icon name="receipt" size={18} /></span>
                বকেয়া তালিকা
              </button>
              <button type="button" className="mob-act" onClick={() => navigate({ tab: "reports" })}>
                <span className="ic"><Icon name="chart" size={18} /></span>
                রিপোর্ট ও স্টক
              </button>
              <a className="mob-act" href="/">
                <span className="ic"><Icon name="arrow" size={18} /></span>
                ওয়েব অ্যাপ
              </a>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
              <span className="small muted mono">{baseUrl}</span>
              <button type="button" className="btn btn-sm btn-danger" onClick={logout}>
                <Icon name="logout" size={15} />লগআউট
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

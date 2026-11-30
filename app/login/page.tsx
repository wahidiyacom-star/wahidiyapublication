import { redirect } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { PWAInstallButton } from "@/components/PWAInstallButton";
import { getUser } from "@/lib/auth";
import { diagnoseDbError, one } from "@/lib/db";
import { login, setupAdmin } from "@/lib/actions/auth";
import { getOrg } from "@/lib/org";

export const metadata = { title: "লগইন" };

const SPINES: [number, string][] = [
  [62, "#8a1c2b"], [78, "#3d4a3f"], [54, "#c9a227"], [88, "#2f3e5c"], [70, "#6b2737"], [92, "#e7dccb"],
  [58, "#4f3b2f"], [82, "#a33b2a"], [66, "#26302c"], [96, "#8a1c2b"], [74, "#5d6b74"], [60, "#d8c3a5"],
  [86, "#402a32"], [52, "#b85c38"], [80, "#323b4a"],
];

export default async function LoginPage() {
  if (await getUser()) redirect("/");
  let hasUsers = true;
  let dbError: ReturnType<typeof diagnoseDbError> | null = null;
  try {
    hasUsers = ((await one<{ n: number }>(`select count(*)::int as n from users`))?.n ?? 0) > 0;
  } catch (e) {
    dbError = diagnoseDbError(e);
    console.error("[boighor] database check failed:", e);
  }
  const org = dbError ? null : await getOrg();
  const publisher = org?.displayName || process.env.PUBLISHER_NAME || "প্রকাশনী";

  return (
    <main className="auth">
      <section className="auth-art" aria-hidden="true">
        <div className="brand" style={{ padding: 0 }}>
          {org?.logo ? <div className="brand-mark has-logo"><img src={org.logo} alt="" /></div> : <div className="brand-mark">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" /></svg>
          </div>}
          <div><b>{publisher}</b><span>{org?.tagline || "স্টক ম্যানেজমেন্ট"}</span></div>
        </div>
        <div>
          <div className="shelf">
            {SPINES.map(([h, c], i) => (
              <i key={i} style={{ height: `${h}%`, width: 18 + ((i * 7) % 16), background: c }} />
            ))}
          </div>
          <h2>প্রতিটি কপির হিসাব, এক জায়গায়।</h2>
          <p>মুদ্রণ থেকে গুদাম, গুদাম থেকে বইবিক্রেতা, আবার ফেরত — প্রতিটি নড়াচড়া চালানসহ লেখা থাকে, তাই স্টক কখনো আন্দাজে চলে না।</p>
        </div>
        <p className="small" style={{ color: "#8f8282" }}>© {new Date().getFullYear()} {publisher}</p>
      </section>

      <section className="auth-form">
        <div className="box">
          {dbError ? (
            <div>
              <h1>{dbError.title}</h1>
              <p className="muted" style={{ margin: "8px 0 18px" }}>{dbError.fix}</p>
              <div className="alert alert-error" role="alert"><span className="mono small" style={{ wordBreak: "break-word" }}>{dbError.detail}</span></div>
              <a className="btn btn-block" href="/login">আবার চেষ্টা করুন</a>
            </div>
          ) : hasUsers ? (
            <>
              <h1>স্বাগতম</h1>
              <p className="muted" style={{ marginBottom: 24 }}>আপনার অ্যাকাউন্টে লগইন করুন</p>
              <ActionForm action={login}>
                <div className="stack" style={{ gap: 16 }}>
                  <div className="field">
                    <label htmlFor="email">ইমেইল</label>
                    <input className="input" id="email" name="email" type="email" autoComplete="username" required autoFocus />
                  </div>
                  <div className="field">
                    <label htmlFor="password">পাসওয়ার্ড</label>
                    <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
                  </div>
                  <button className="btn btn-primary btn-block" type="submit">লগইন</button>
                </div>
              </ActionForm>
            </>
          ) : (
            <>
              <h1>প্রথমবার সেটআপ</h1>
              <p className="muted" style={{ marginBottom: 24 }}>অ্যাডমিন অ্যাকাউন্ট তৈরি করুন। সেটআপ কী হলো Vercel-এ রাখা <span className="mono">SETUP_KEY</span>।</p>
              <ActionForm action={setupAdmin}>
                <div className="stack" style={{ gap: 16 }}>
                  <div className="field"><label htmlFor="setup_key">সেটআপ কী</label><input className="input" id="setup_key" name="setup_key" type="password" required /></div>
                  <div className="field"><label htmlFor="name">আপনার নাম</label><input className="input" id="name" name="name" required /></div>
                  <div className="field"><label htmlFor="email">ইমেইল</label><input className="input" id="email" name="email" type="email" autoComplete="username" required /></div>
                  <div className="field"><label htmlFor="password">পাসওয়ার্ড</label><input className="input" id="password" name="password" type="password" minLength={8} autoComplete="new-password" required /><p className="hint">অন্তত ৮ অক্ষর</p></div>
                  <button className="btn btn-primary btn-block" type="submit">অ্যাডমিন তৈরি করে শুরু করুন</button>
                </div>
              </ActionForm>
            </>
          )}
          <div style={{ marginTop: 18, display: "flex", justifyContent: "center" }}>
            <PWAInstallButton variant="inline" />
          </div>
        </div>
      </section>
    </main>
  );
}

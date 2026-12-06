"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { PWAInstallButton } from "./PWAInstallButton";
import { logout } from "@/lib/actions/auth";
import { initials } from "@/lib/format";

const NAV = [
  { href: "/", label: "ড্যাশবোর্ড", icon: "dashboard" },
  { href: "/books", label: "বই (আইটেম)", icon: "book" },
  { href: "/stock", label: "স্টক", icon: "layers" },
  { href: "/documents", label: "চালান ও লেনদেন", icon: "file" },
  { href: "/payments", label: "আদায় ও পরিশোধ", icon: "wallet" },
  { href: "/expenses", label: "খরচ", icon: "receipt" },
  { href: "/cashflow", label: "নগদ প্রবাহ", icon: "trending" },
  { href: "/parties", label: "পার্টি ও হিসাব", icon: "users" },
  { href: "/locations", label: "লোকেশন", icon: "pin" },
  { href: "/reports", label: "রিপোর্ট", icon: "chart" },
];

export function Shell({ user, publisher, tagline, logo, children }: {
  user: { name: string; role: string }; publisher: string; tagline?: string | null; logo?: string | null; children: ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

  return (
    <div className="shell" data-open={open}>
      <aside className="sidebar" aria-label="প্রধান মেনু">
        <div className="brand">
          <div className="brand-mark has-logo"><img src={logo || "/app-logo.png"} alt="" /></div>
          <div><b>{publisher}</b><span>{tagline || "স্টক ম্যানেজমেন্ট"}</span></div>
        </div>
        <nav className="nav">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined}>
              <Icon name={n.icon} size={18} />{n.label}
            </Link>
          ))}
          <div className="nav-label">অ্যাকাউন্ট</div>
          <Link href="/settings" aria-current={active("/settings") ? "page" : undefined}>
            <Icon name="settings" size={18} />সেটিংস ও ব্যবহারকারী
          </Link>
        </nav>
        <div style={{ marginTop: "auto", paddingTop: 12 }}>
          <PWAInstallButton variant="sidebar" />
          <div className="side-foot" style={{ marginTop: 0 }}>
            <div className="avatar" aria-hidden>{initials(user.name)}</div>
            <div className="who"><b>{user.name}</b><span>{user.role === "admin" ? "অ্যাডমিন" : "স্টাফ"}</span></div>
            <form action={logout}>
              <button className="icon-btn" title="লগআউট" aria-label="লগআউট"><Icon name="logout" size={18} /></button>
            </form>
          </div>
        </div>
      </aside>
      <div className="scrim" onClick={() => setOpen(false)} />
      <div>
        <header className="topbar">
          <button className="icon-btn" aria-label="মেনু খুলুন" onClick={() => setOpen(true)}><Icon name="menu" size={20} /></button>
          <b style={{ flex: 1 }}>{publisher}</b>
          <PWAInstallButton variant="inline" />
        </header>
        <main className="main">{children}</main>
      </div>
    </div>
  );
}

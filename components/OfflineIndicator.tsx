"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";

export function OfflineIndicator() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    setOffline(!navigator.onLine);
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      className="alert alert-warn"
      style={{
        position: "fixed",
        bottom: 16,
        left: 16,
        zIndex: 60,
        margin: 0,
        boxShadow: "var(--shadow-lg)",
      }}
    >
      <Icon name="alert" size={16} />
      <span>ইন্টারনেট সংযোগ নেই — অফলাইন অবস্থায় আছেন</span>
    </div>
  );
}

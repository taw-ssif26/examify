"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Mail, Settings2, ShieldCheck } from "lucide-react";
import AppShell from "@/components/AppShell";
import { LoadingBlock, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export default function Settings() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    api("me").then(setUser).catch((requestError) => setError(errorMessage(requestError)));
    const saved = window.localStorage.getItem("ekjam-reduce-motion");
    const shouldReduce = saved == null ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : saved === "true";
    setReduceMotion(shouldReduce);
    document.documentElement.classList.toggle("reduce-motion", shouldReduce);
  }, []);
  const signOut = async () => { try { await api("logout", {}); } catch { /* expired sessions can still leave */ } router.push("/login"); };
  return (
    <AppShell title="Settings">
      {!user && !error ? <LoadingBlock label="Loading account settings" /> : <>
        <div className="page-heading"><div><div className="eyebrow"><span />ACCOUNT / PREFERENCES</div><h2>Your workspace, your controls.</h2><p>Account details and accessibility preferences for your EKJAM session.</p></div></div>
        <StatusMessage>{error}</StatusMessage>
        <div className="settings-grid"><section className="panel"><div className="panel-head"><h3>Account</h3><Mail size={16} /></div><div className="panel-body"><div className="field"><label>Email address</label><input value={user?.email || ""} readOnly /></div><div className="modal-note">Email and password changes require the account management API. Your current session is secured with an HTTP-only cookie.</div><button className="button button-outline" type="button" onClick={signOut}><LogOut size={15} /> Sign out of this device</button></div></section><section className="panel"><div className="panel-head"><h3>Accessibility</h3><Settings2 size={16} /></div><div className="panel-body"><label className="checkbox"><input type="checkbox" checked={reduceMotion} onChange={(event) => { setReduceMotion(event.target.checked); document.documentElement.classList.toggle("reduce-motion", event.target.checked); window.localStorage.setItem("ekjam-reduce-motion", String(event.target.checked)); }} /> Reduce interface motion</label><p className="field-hint settings-copy">Your operating system’s reduced-motion preference is always respected. This preference is stored only in this browser.</p><div className="modal-note"><ShieldCheck size={14} /> EKJAM uses a dark, high-contrast interface by default.</div></div></section></div>
        <Link className="text-link settings-profile-link" href="/profile/edit">Edit your detailed academic profile <span>→</span></Link>
      </>}
    </AppShell>
  );
}

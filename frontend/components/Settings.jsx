"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Mail, Monitor, Moon, Settings2, ShieldCheck, Sun } from "lucide-react";
import AppShell from "@/components/AppShell";
import { DataSkeleton, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { applyPreferences, readFontStorage, readReducedMotionStorage, readThemeStorage } from "@/lib/theme";

export default function Settings() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reduceMotion, setReduceMotion] = useState(false);
  const [theme, setTheme] = useState("system");
  const [fontScale, setFontScale] = useState("100");
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    api("me").then(setUser).catch((requestError) => setError(errorMessage(requestError)));
    const savedMotion = readReducedMotionStorage();
    const shouldReduce = savedMotion == null ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : savedMotion;
    const savedTheme = readThemeStorage();
    const savedFont = readFontStorage();
    setReduceMotion(shouldReduce); setTheme(savedTheme); setFontScale(savedFont);
    applyPreferences({ theme: savedTheme, motion: shouldReduce, scale: savedFont });
  }, []);

  const signOut = async () => { try { await api("logout", {}); } catch { /* expired sessions can still leave */ } router.push("/login"); router.refresh(); };
  const changeTheme = (value) => { setTheme(value); applyPreferences({ theme: value }, true); };
  const changeFont = (value) => { setFontScale(value); applyPreferences({ scale: value }, true); };
  const changeMotion = (value) => { setReduceMotion(value); applyPreferences({ motion: value }, true); };
  const requestPasswordReset = async () => {
    if (!user?.email) return;
    setSavingPassword(true); setMessage(""); setError("");
    try { const result = await api("auth/forgot-password", { email: user.email }); setMessage(result.message); }
    catch (requestError) { setError(errorMessage(requestError)); }
    finally { setSavingPassword(false); }
  };

  return <AppShell title="Settings">
    {!user && !error ? <DataSkeleton variant="list" count={2} label="Loading account settings" /> : <>
      <div className="page-heading"><div><div className="eyebrow"><span />ACCOUNT / PREFERENCES</div><h2>Your workspace, your controls.</h2><p>Account security, appearance, typography, and accessibility preferences.</p></div></div>
      <StatusMessage tone={message ? "success" : "error"}>{error || message}</StatusMessage>
      <div className="settings-grid"><section className="panel"><div className="panel-head"><h3>Account & security</h3><Mail size={16} /></div><div className="panel-body"><div className="field"><label htmlFor="settings-email">Email address</label><input id="settings-email" value={user?.email || ""} readOnly /></div><div className="modal-note">Your session uses an HTTP-only cookie. Password reset links expire after 30 minutes and revoke existing sessions.</div><div className="modal-actions settings-actions"><button className="button button-outline" type="button" onClick={requestPasswordReset} disabled={savingPassword}>{savingPassword ? "Requesting…" : "Reset password"}</button><button className="button button-ghost" type="button" onClick={signOut}><LogOut size={15} /> Sign out</button></div></div></section>
      <section className="panel"><div className="panel-head"><h3>Appearance & accessibility</h3><Settings2 size={16} /></div><div className="panel-body"><div className="field"><span className="field-label">Color theme</span><div className="theme-options" role="group" aria-label="Color theme">{[["system", "System", Monitor], ["dark", "Dark", Moon], ["light", "Light", Sun]].map(([value, label, Icon]) => <button key={value} type="button" className={theme === value ? "active" : ""} aria-pressed={theme === value} onClick={() => changeTheme(value)}><Icon size={15} />{label}</button>)}</div></div><div className="field"><label htmlFor="font-scale">Interface text size</label><select id="font-scale" className="input" value={fontScale} onChange={(event) => changeFont(event.target.value)}><option value="90">Compact · 90%</option><option value="100">Default · 100%</option><option value="110">Large · 110%</option><option value="125">Extra large · 125%</option></select></div><label className="checkbox"><input type="checkbox" checked={reduceMotion} onChange={(event) => changeMotion(event.target.checked)} /> Reduce interface motion</label><p className="field-hint settings-copy">Your operating system’s reduced-motion preference is respected. Preferences are stored in this browser.</p><div className="modal-note"><ShieldCheck size={14} /> Examify remembers your theme, text size, and motion choice.</div></div></section></div>
      <div className="settings-profile-links"><Link className="text-link" href="/profile/edit">Edit your detailed academic profile <span>→</span></Link><Link className="text-link" href="/profile">View profile & privacy controls <span>→</span></Link></div>
    </>}
  </AppShell>;
}

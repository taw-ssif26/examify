"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, Mail, ShieldCheck } from "lucide-react";
import Brand from "@/components/Brand";
import AvatarUploader from "@/components/AvatarUploader";
import { StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const emptyProfile = { full_name: "", class_name: "", institute: "", bio: "", username: "", avatar: null };

function passwordScore(password) {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.min(score, 4);
}

export default function AuthScreen({ mode = "login" }) {
  const router = useRouter();
  const isRegister = mode === "register";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState(emptyProfile);
  const [showPassword, setShowPassword] = useState(false);
  const [token, setToken] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [resetMode, setResetMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState("error");
  const [registered, setRegistered] = useState(false);
  const score = useMemo(() => passwordScore(password), [password]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verify = params.get("verify");
    const reset = params.get("reset");
    const oauth = params.get("oauth");
    if (verify) setToken(verify);
    if (reset) { setResetToken(reset); setResetMode(true); }
    if (oauth === "success") {
      setMessageTone("success"); setMessage("Google sign-in succeeded. Opening your workspace…");
      api("me").then(() => { router.push("/dashboard"); router.refresh(); }).catch((error) => {
        setMessageTone("error"); setMessage(errorMessage(error));
      });
    } else if (oauth === "error") {
      setMessageTone("error"); setMessage("Google sign-in could not be completed. Try again or use your password.");
    }
  }, []);

  const updateProfile = (key, value) => setProfile((previous) => ({ ...previous, [key]: value }));
  const notify = (text, tone = "error") => { setMessageTone(tone); setMessage(text); };

  const submit = async (event) => {
    event.preventDefault(); setMessage("");
    if (password.length < 8) { notify("Use at least 8 characters for your password."); return; }
    setLoading(true);
    try {
      if (resetMode) {
        const result = await api("auth/reset-password", { token: resetToken, password });
        notify(result.message || "Your password has been updated.", "success");
        setResetMode(false); setResetToken(""); setPassword("");
        router.push("/login");
      } else if (isRegister) {
        const result = await api("register", { email, password, ...profile, username: profile.username.trim() || null, avatar: profile.avatar || null });
        setRegistered(true); notify(result.message || "Check your email for the verification link.", "success");
      } else {
        await api("login", { email, password, ...(token ? { token } : {}) });
        router.push("/dashboard"); router.refresh();
      }
    } catch (error) { notify(errorMessage(error)); }
    finally { setLoading(false); }
  };

  const forgotPassword = async () => {
    if (!email.trim()) { notify("Enter your email address first."); return; }
    setLoading(true); setMessage("");
    try { const result = await api("auth/forgot-password", { email }); notify(result.message, "success"); }
    catch (error) { notify(errorMessage(error)); }
    finally { setLoading(false); }
  };

  const googleSignIn = async () => {
    setLoading(true); setMessage("");
    try { const result = await api("auth/google/start"); window.location.assign(result.authorization_url); }
    catch (error) { notify(errorMessage(error)); setLoading(false); }
  };

  const verifying = !!token && !isRegister && !resetMode;
  const title = resetMode ? "Choose a new password." : verifying ? "Verify & sign in." : isRegister ? "Begin your journey." : "Enter your workspace.";
  const description = resetMode ? "Use the secure link from your email to set a new password. Existing sessions will be signed out." : verifying ? "Enter the password you registered with to activate your EKJAM account." : isRegister ? "Tell us about your academic identity, then secure your account." : "Your next chapter of academic mastery awaits.";

  return <main className={`auth-page ${isRegister ? "register-page" : ""}`}>
    <img className="auth-background" src="/images/emerald-corridor.jpg" alt="" /><div className="auth-shade" />
    <Link className="auth-back" href="/"><ArrowLeft size={15} /> Back to EKJAM</Link>
    <section className={`auth-panel ${isRegister ? "registration-panel" : ""}`}>
      <Link href="/"><Brand /></Link>
      <div className="eyebrow"><span />{resetMode ? "PASSWORD RECOVERY" : verifying ? "ACCOUNT VERIFICATION" : isRegister ? "CREATE YOUR ACCOUNT" : "WELCOME BACK"}</div>
      <h1>{title}</h1><p>{description}</p>
      {registered ? <div className="auth-success"><StatusMessage tone="success">{message}</StatusMessage><div className="modal-note">For local development, the verification link is printed in the backend terminal. In production, it is sent through Brevo.</div><Link className="button button-primary" href="/login">Continue to sign in <ArrowRight size={16} /></Link></div> : <form className="auth-form" onSubmit={submit}>
        {!resetMode && <div className="field"><label htmlFor="email">Email address</label><div className="input-with-icon"><Mail size={16} /><input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required /></div></div>}
        <div className="field"><label htmlFor="password">Password</label><div className="password-wrap"><input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete={resetMode ? "new-password" : isRegister ? "new-password" : "current-password"} placeholder="At least 8 characters" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /><button className="password-toggle" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>{isRegister && password && <><div className="password-strength" aria-label={`Password strength ${score} of 4`}>{[1, 2, 3, 4].map((level) => <i key={level} className={score >= level ? "filled" : ""} />)}</div><span className="password-strength-label">{score <= 1 ? "Keep going — use a longer, unique password" : score <= 2 ? "Getting stronger" : score === 3 ? "Strong password" : "Excellent password"}</span></>}</div>
        {isRegister && <><div className="auth-section-label"><span />ACADEMIC PROFILE</div><div className="form-grid registration-fields"><div className="field full"><label htmlFor="full-name">Full name</label><input id="full-name" autoComplete="name" maxLength={120} placeholder="Your full name" value={profile.full_name} onChange={(event) => updateProfile("full_name", event.target.value)} required /></div><div className="field"><label htmlFor="class-name">Class / year</label><input id="class-name" maxLength={120} placeholder="e.g. HSC, Class 12" value={profile.class_name} onChange={(event) => updateProfile("class_name", event.target.value)} required /></div><div className="field"><label htmlFor="institute">Institute</label><input id="institute" autoComplete="organization" maxLength={200} placeholder="School or university" value={profile.institute} onChange={(event) => updateProfile("institute", event.target.value)} required /></div><div className="field full"><label htmlFor="username">Username <span className="optional">optional</span></label><input id="username" autoComplete="username" maxLength={30} placeholder="e.g. amina_r" value={profile.username} onChange={(event) => updateProfile("username", event.target.value)} /><span className="field-hint">3–30 letters, numbers, or underscores. Must be unique.</span></div><div className="field full"><label htmlFor="bio">Bio <span className="optional">optional</span></label><textarea id="bio" maxLength={1000} placeholder="A short note about your academic goals" value={profile.bio} onChange={(event) => updateProfile("bio", event.target.value)} /></div><div className="field full"><span className="field-label">Profile picture <span className="optional">optional</span></span><AvatarUploader value={profile.avatar} onChange={(value) => updateProfile("avatar", value)} /></div></div></>}
        <StatusMessage tone={messageTone}>{message}</StatusMessage>
        <button className="button button-primary" type="submit" disabled={loading}>{loading ? <><span className="button-spinner" /> Please wait</> : <>{resetMode ? "Update password" : verifying ? "Verify & sign in" : isRegister ? "Create account" : "Sign in to EKJAM"}<ArrowRight size={16} /></>}</button>
      </form>}
      {!registered && !resetMode && <><div className="auth-secondary-actions"><button className="text-link" type="button" onClick={forgotPassword} disabled={loading}>Forgot password?</button>{!isRegister && <button className="button button-outline google-button" type="button" onClick={googleSignIn} disabled={loading}>Continue with Google <ArrowRight size={14} /></button>}</div><p className="auth-switch">{isRegister ? <>Already have an account? <Link href="/login">Sign in</Link></> : <>New to EKJAM? <Link href="/register">Create an account</Link></>}</p></>}
      {resetMode && <p className="auth-switch"><Link href="/login">Back to sign in</Link></p>}
      <div className="auth-footer"><span><ShieldCheck size={12} /> SECURE ACCOUNT ACCESS</span><span><KeyRound size={12} /> HTTP-ONLY SESSION</span></div>
    </section>
  </main>;
}

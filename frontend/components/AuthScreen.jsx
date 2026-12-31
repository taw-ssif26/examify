"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, Mail, ShieldCheck } from "lucide-react";
import Brand from "@/components/Brand";
import { StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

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
  const [showPassword, setShowPassword] = useState(false);
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState("error");
  const [registered, setRegistered] = useState(false);
  const score = useMemo(() => passwordScore(password), [password]);

  useEffect(() => {
    const verify = new URLSearchParams(window.location.search).get("verify");
    if (verify) setToken(verify);
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setMessage("");
    if (password.length < 8) {
      setMessage("Use at least 8 characters for your password.");
      return;
    }
    setLoading(true);
    try {
      if (isRegister) {
        const result = await api("register", { email, password });
        setRegistered(true);
        setMessageTone("success");
        setMessage(result.message || "Check your email for the verification link.");
      } else {
        await api("login", { email, password, ...(token ? { token } : {}) });
        router.push("/dashboard");
        router.refresh();
      }
    } catch (error) {
      setMessageTone("error");
      setMessage(errorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const verifying = !!token && !isRegister;
  return (
    <main className="auth-page">
      <img className="auth-background" src="/images/emerald-corridor.jpg" alt="" />
      <div className="auth-shade" />
      <Link className="auth-back" href="/"><ArrowLeft size={15} /> Back to EKJAM</Link>
      <section className="auth-panel">
        <Link href="/" aria-label="EKJAM home"><Brand /></Link>
        <div className="eyebrow"><span />{verifying ? "ACCOUNT VERIFICATION" : isRegister ? "CREATE YOUR ACCOUNT" : "WELCOME BACK"}</div>
        <h1>{verifying ? "Verify & sign in." : isRegister ? "Begin your journey." : "Enter your workspace."}</h1>
        <p>{verifying ? "Enter the password you registered with to activate your EKJAM account." : isRegister ? "A disciplined approach to examination starts here." : "Your next chapter of academic mastery awaits."}</p>
        {registered ? (
          <div className="auth-success">
            <StatusMessage tone="success">{message}</StatusMessage>
            <div className="modal-note">For local development, the verification link is printed in the backend terminal. In production, it is sent to your email.</div>
            <Link className="button button-primary" href="/login">Continue to sign in <ArrowRight size={16} /></Link>
          </div>
        ) : (
          <form className="auth-form" onSubmit={submit}>
            <div className="field">
              <label htmlFor="email">Email address</label>
              <div className="input-with-icon"><Mail size={16} /><input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <div className="password-wrap">
                <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete={isRegister ? "new-password" : "current-password"} placeholder="At least 8 characters" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
                <button className="password-toggle" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
              </div>
              {isRegister && password && <><div className="password-strength" aria-label={`Password strength ${score} of 4`}>{[1, 2, 3, 4].map((level) => <i key={level} className={score >= level ? "filled" : ""} />)}</div><span className="password-strength-label">{score <= 1 ? "Keep going — use a longer, unique password" : score <= 2 ? "Getting stronger" : score === 3 ? "Strong password" : "Excellent password"}</span></>}
            </div>
            <StatusMessage>{message}</StatusMessage>
            <button className="button button-primary" type="submit" disabled={loading}>{loading ? <><span className="button-spinner" /> Please wait</> : <>{verifying ? "Verify & sign in" : isRegister ? "Create account" : "Sign in to EKJAM"}<ArrowRight size={16} /></>}</button>
          </form>
        )}
        {!registered && <p className="auth-switch">{isRegister ? <>Already have an account? <Link href="/login">Sign in</Link></> : <>New to EKJAM? <Link href="/register">Create an account</Link></>}</p>}
        <div className="auth-footer"><span><ShieldCheck size={12} /> SECURE ACCOUNT ACCESS</span><span><KeyRound size={12} /> HTTP-ONLY SESSION</span></div>
      </section>
    </main>
  );
}

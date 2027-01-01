"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  Trophy,
  UserRound,
  X,
} from "lucide-react";
import Brand from "@/components/Brand";

const publicLinks = [
  { label: "Home", href: "/", icon: Home },
  { label: "Practice questions", href: "/practice", icon: BookOpen },
  { label: "Public examinations", href: "/catalog", icon: LayoutGrid },
  { label: "Contribute a question", href: "/contribute", icon: Plus },
  { label: "Leaderboard", href: "/leaderboard", icon: Trophy },
  { label: "Meet the Developer", href: "/developer", icon: UserRound },
];

export default function Navigation({ variant = "public", user = null, items = null, onSignOut = null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const closeRef = useRef(null);
  const links = items || (variant === "app" ? [] : publicLinks);
  const home = variant === "app" ? "/dashboard" : "/";

  useEffect(() => {
    const query = window.matchMedia("(max-width: 900px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  const active = (href) => !href.includes("?") && !href.includes("#") && pathname === href;

  return <>
    <aside
      id="primary-navigation"
      className={`navigation-sidebar ${variant}-sidebar ${variant === "app" ? "app-sidebar" : ""} ${open ? "is-open" : ""}`}
      aria-label="Primary navigation"
      inert={mobile && !open ? true : undefined}
    >
      <div className="navigation-brand">
        <Link href={home} onClick={close}><Brand compact={variant !== "landing"} /></Link>
        <button ref={closeRef} className="navigation-close" type="button" onClick={close} aria-label="Close navigation"><X size={20} /></button>
      </div>
      <div className="navigation-section-label">{variant === "app" ? "WORKSPACE / NAVIGATION" : "EXPLORE / EKJAM"}</div>
      <nav className="navigation-links sidebar-nav" aria-label={variant === "app" ? "Workspace navigation" : "Main navigation"}>
        {links.map((item) => {
          const Icon = item.icon || BookOpen;
          return <Link key={item.label} href={item.href} className={active(item.href) ? "active" : ""} onClick={close} aria-current={active(item.href) ? "page" : undefined}>
            <Icon size={16} strokeWidth={1.5} /><span>{item.label}</span>
          </Link>;
        })}
      </nav>
      <div className="navigation-palette" aria-label="Emerald and gold navigation palette"><i /><i /><i /><span>EMERALD / GOLD</span></div>
      <div className="navigation-footer sidebar-bottom">
        {variant === "app" && user ? <>
          <div className="navigation-user"><strong>{user.profile?.full_name || user.email?.split("@")[0] || "EKJAM student"}</strong><small>{user.email}</small></div>
          <Link href="/profile" onClick={close}><UserRound size={15} />Profile</Link>
          <Link href="/settings" onClick={close}><Settings size={15} />Settings</Link>
          <button className="sidebar-signout" type="button" onClick={() => { close(); onSignOut?.(); }}><LogOut size={15} />Sign out</button>
        </> : <>
          <Link href="/login" onClick={close}>Log In</Link>
          <Link className="button button-small button-outline navigation-join" href="/register" onClick={close}>Get Started <ArrowUpRight size={14} /></Link>
        </>}
      </div>
    </aside>
    <button className="navigation-mobile-toggle" type="button" onClick={() => setOpen(true)} aria-label="Open navigation" aria-expanded={open} aria-controls="primary-navigation"><Menu size={21} /></button>
    {open && <button className="navigation-backdrop" type="button" aria-label="Close navigation" onClick={close} />}
  </>;
}

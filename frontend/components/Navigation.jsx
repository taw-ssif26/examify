"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, BarChart3, BookOpen, FolderOpen, Home, LayoutGrid, LogOut, Menu, Plus, Settings, ShieldCheck, Trophy, UserRound, X } from "lucide-react";
import Brand from "@/components/Brand";
import ThemeToggle from "@/components/ThemeToggle";

const landingLinks = [
  { label: "Home", href: "/", icon: Home },
  { label: "Explore", href: "/catalog", icon: LayoutGrid },
  { label: "About", href: "/#about", icon: UserRound },
  { label: "Meet the Developer", href: "/developer", icon: UserRound },
];

const publicLinks = [
  { label: "Home", href: "/", icon: Home },
  { label: "Practice", href: "/practice", icon: BookOpen },
  { label: "Explore", href: "/catalog", icon: LayoutGrid },
  { label: "Contribute", href: "/contribute", icon: Plus },
  { label: "Leaderboard", href: "/leaderboard", icon: Trophy },
  { label: "Meet the Developer", href: "/developer", icon: UserRound },
];

const appLinks = [
  { label: "Overview", href: "/dashboard", icon: Home },
  { label: "Practice", href: "/practice", icon: BookOpen },
  { label: "Examinations", href: "/exams", icon: LayoutGrid },
  { label: "Question Bank", href: "/question-bank", icon: FolderOpen },
  { label: "Performance", href: "/performance", icon: BarChart3 },
  { label: "Leaderboard", href: "/leaderboard", icon: Trophy },
  { label: "Templates", href: "/templates", icon: LayoutGrid },
  { label: "Contribute", href: "/contribute", icon: Plus },
  { label: "Meet the Developer", href: "/developer", icon: UserRound },
];

export default function Navigation({ variant = "public", user = null, items = null, onSignOut = null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const toggleRef = useRef(null);
  const wasOpen = useRef(false);
  const isApp = variant === "app";
  const links = items || (isApp ? appLinks : variant === "landing" ? landingLinks : publicLinks);
  const home = isApp ? "/dashboard" : "/";

  useEffect(() => {
    const query = window.matchMedia("(max-width: 900px)");
    const update = () => { setMobile(query.matches); if (!query.matches) setOpen(false); };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (!open) {
      if (wasOpen.current) toggleRef.current?.focus();
      wasOpen.current = false;
      return undefined;
    }
    wasOpen.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => closeRef.current?.focus());
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      } else if (!panelRef.current.contains(document.activeElement)) {
        event.preventDefault(); first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  const active = (href) => !href.includes("?") && !href.includes("#") && pathname === href;
  const navLinks = (mobileMenu = false) => <nav className={mobileMenu ? "mobile-nav-links" : "navigation-links sidebar-nav"} aria-label={isApp ? "Workspace navigation" : "Main navigation"}>
    {links.map((item) => {
      const Icon = item.icon || BookOpen;
      return <Link key={item.label} href={item.href} className={active(item.href) ? "active" : ""} onClick={close} aria-current={active(item.href) ? "page" : undefined}><Icon size={mobileMenu ? 18 : 16} strokeWidth={1.6} /><span>{item.label}</span>{mobileMenu && <ArrowUpRight size={15} />}</Link>;
    })}
  </nav>;

  if (!isApp) return <header className={`public-header ${variant}-header`}>
    <div className="public-header-inner">
      <Link className="public-brand" href={home} aria-label="Examify home"><Brand /></Link>
      <div className="public-desktop-nav">{navLinks()}</div>
      <div className="public-header-actions">
        <ThemeToggle />
        {variant === "landing" ? <Link className="button button-primary button-small" href="/dashboard">Enter platform <ArrowUpRight size={14} /></Link> : <><Link className="public-login" href="/login">Log in</Link><Link className="button button-primary button-small" href="/register">Get started <ArrowUpRight size={14} /></Link></>}
        <button ref={toggleRef} className="public-menu-toggle" type="button" onClick={() => setOpen(true)} aria-label="Open navigation" aria-expanded={open} aria-controls="primary-navigation"><Menu size={20} /></button>
      </div>
    </div>
    {open && <div className="public-mobile-menu" id="primary-navigation" ref={panelRef} role="dialog" aria-modal="true" aria-label="Navigation menu">
      <div className="mobile-menu-top"><Brand /><button ref={closeRef} className="icon-button" type="button" onClick={close} aria-label="Close navigation"><X size={19} /></button></div>
      {navLinks(true)}
      <div className="mobile-menu-actions">{variant === "landing" ? <Link className="button button-primary" href="/dashboard" onClick={close}>Enter platform <ArrowUpRight size={15} /></Link> : <><Link className="button button-outline" href="/login" onClick={close}>Log in</Link><Link className="button button-primary" href="/register" onClick={close}>Get started <ArrowUpRight size={15} /></Link></>}<ThemeToggle /></div>
      <p className="mobile-menu-foot">PREPARE WITH PURPOSE · PERFORM WITH CONFIDENCE</p>
    </div>}
  </header>;

  return <>
    <aside ref={panelRef} id="primary-navigation" className={`navigation-sidebar app-sidebar ${open ? "is-open" : ""}`} aria-label="Primary navigation" inert={mobile && !open ? true : undefined}>
      <div className="navigation-brand"><Link href={home} onClick={close}><Brand compact /></Link><button ref={closeRef} className="navigation-close" type="button" onClick={close} aria-label="Close navigation"><X size={19} /></button></div>
      <div className="navigation-section-label">WORKSPACE / NAVIGATION</div>
      {navLinks()}
      <div className="navigation-edition"><span />PREPARATION, PRECISELY</div>
      <div className="navigation-footer sidebar-bottom">
        {user && <><div className="navigation-user"><strong>{user.profile?.full_name || user.email?.split("@")[0] || "Examify student"}</strong><small>{user.email}</small></div><ThemeToggle /><Link href="/profile" onClick={close}><UserRound size={15} />Profile</Link><Link href="/settings" onClick={close}><Settings size={15} />Settings</Link><button className="sidebar-signout" type="button" onClick={() => { close(); onSignOut?.(); }}><LogOut size={15} />Sign out</button></>}
      </div>
    </aside>
    <button ref={toggleRef} className="navigation-mobile-toggle" type="button" onClick={() => setOpen(true)} aria-label="Open navigation" aria-expanded={open} aria-controls="primary-navigation"><Menu size={20} /></button>
    {open && <button className="navigation-backdrop" type="button" aria-label="Close navigation" onClick={close} />}
    <nav className="app-mobile-bottom" aria-label="Compact workspace navigation">
      {[appLinks[0], appLinks[1], appLinks[2], appLinks[4]].map((item) => { const Icon = item.icon; return <Link key={item.href} href={item.href} className={active(item.href) ? "active" : ""}><Icon size={17} /><span>{item.label === "Overview" ? "Home" : item.label === "Performance" ? "Progress" : item.label}</span></Link>; })}
    </nav>
  </>;
}

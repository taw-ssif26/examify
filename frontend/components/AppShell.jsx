"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  FolderOpen,
  Home,
  LayoutGrid,
  Plus,
  Search,
  ShieldCheck,
  Trophy,
  UserRound,
} from "lucide-react";
import Brand from "@/components/Brand";
import Navigation from "@/components/Navigation";
import { DataSkeleton, NewYearBanner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const navItems = [
  { label: "Overview", href: "/dashboard", icon: Home },
  { label: "Practice questions", href: "/practice", icon: BookOpen },
  { label: "Explore Examinations", href: "/exams", icon: LayoutGrid },
  { label: "My Examinations", href: "/exams?view=mine", icon: BookOpen },
  { label: "Question Bank", href: "/question-bank", icon: FolderOpen },
  { label: "Contribute a question", href: "/contribute", icon: Plus },
  { label: "Meet the Developer", href: "/developer", icon: UserRound },
  { label: "Templates", href: "/templates", icon: LayoutGrid },
  { label: "Competitions", href: "/leaderboard", icon: Trophy },
  { label: "Leaderboard", href: "/leaderboard?view=rankings", icon: BarChart3 },
  { label: "Performance", href: "/performance", icon: BarChart3 },
];

function AccessState({ message, retry }) {
  return (
    <main className="auth-page">
      <img className="auth-background" src="/images/emerald-corridor.jpg" alt="" />
      <div className="auth-shade" />
      <section className="auth-panel access-panel">
        <Link href="/"><Brand /></Link>
        <div className="eyebrow"><span />WORKSPACE ACCESS</div>
        <h1>{message?.status === 401 ? "Sign in to continue." : "Workspace unavailable."}</h1>
        <p>{message?.status === 401 ? "Your EKJAM session is not active. Sign in to access your examinations and progress." : "We could not reach the EKJAM workspace. Check that the backend is running and try again."}</p>
        <div className="auth-form">
          {message?.status === 401 ? <Link className="button button-primary" href="/login">Sign in <UserRound size={16} /></Link> : <button className="button button-primary" type="button" onClick={retry}>Try again</button>}
          <Link className="button button-ghost" href="/">Return to the landing page</Link>
        </div>
      </section>
    </main>
  );
}

function PublicShell({ title, children }) {
  return (
    <div className="public-workspace">
      <NewYearBanner />
      <Navigation variant="public" />
      <main className="app-content public-content"><div className="public-workspace-label">{title} / EKJAM</div>{children}</main>
    </div>
  );
}

export default function AppShell({ children, title = "Workspace", allowAnonymous = false }) {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [accessError, setAccessError] = useState(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const loadUser = async () => {
    setLoading(true);
    setAccessError(null);
    try {
      setUser(await api("me"));
    } catch (error) {
      setAccessError(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadUser(); }, []);

  const signOut = async () => {
    try { await api("logout", {}); } catch { /* Clear the local route even if the session already expired. */ }
    router.push("/login");
    router.refresh();
  };

  if (allowAnonymous && (loading || !user || accessError)) return <PublicShell title={title}>{children}</PublicShell>;
  if (accessError) return <AccessState message={accessError} retry={loadUser} />;
  if (loading || !user) return <main className="app-page"><DataSkeleton variant="list" count={3} label="Opening your EKJAM workspace" /></main>;

  const profile = user.profile;
  const displayName = profile?.full_name || user.email?.split("@")[0] || "EK";
  const initials = displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const avatar = profile?.avatar;
  const isAdmin = user.role === "admin" || user.role === "super_admin";
  const isTeacher = user.role === "teacher";
  const roleLabel = user.role === "super_admin" ? "SUPER ADMIN" : user.role === "admin" ? "ADMIN" : user.role === "teacher" ? "TEACHER" : "STUDENT";
  const items = isAdmin
    ? [...navItems, { label: "Admin", href: "/admin", icon: ShieldCheck }, { label: "Contribution review", href: "/admin/contributions", icon: ShieldCheck }]
    : isTeacher ? [...navItems, { label: "Teacher studio", href: "/teacher", icon: ShieldCheck }] : navItems;
  const search = (event) => {
    event.preventDefault();
    if (query.trim()) router.push(`/exams?q=${encodeURIComponent(query.trim())}`);
  };

  return (
    <div className="app-shell">
      <Navigation variant="app" user={user} items={items} onSignOut={signOut} />
      <div className="app-main">
        <NewYearBanner />
        <header className="app-topbar">
          <div className="app-topbar-left"><h1>{title}</h1><span className={`badge ${user.role === "super_admin" ? "gold" : "emerald"}`}>{roleLabel}</span></div>
          <div className="app-topbar-right">
            <form className="topbar-search" onSubmit={search}><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search examinations" aria-label="Search examinations" /></form>
            <Link className="avatar" href="/profile">{avatar ? <img src={avatar} alt="" /> : initials}<span className="sr-only">Open profile</span></Link>
          </div>
        </header>
        <main className="app-content">{children}</main>
      </div>
    </div>
  );
}

export function WorkspaceError({ error, onRetry }) {
  return <div className="empty-state"><FolderOpen size={28} strokeWidth={1.3} /><h3>We couldn’t load this workspace</h3><p>{typeof error === "string" ? error : errorMessage(error)}</p><button className="button button-outline" type="button" onClick={onRetry}>Try again</button></div>;
}

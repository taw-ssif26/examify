"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, CalendarDays, GraduationCap, Mail, ShieldCheck, UserRound } from "lucide-react";
import AppShell, { WorkspaceError } from "@/components/AppShell";
import { DataSkeleton } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import useHome from "@/lib/useHome";

function initialsFor(name, email) {
  const source = name || email?.split("@")[0] || "EX";
  return source.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
}

function formatDate(value) {
  if (!value) return "Not available";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export default function Profile() {
  const { home, error, loading, refresh } = useHome();
  const [user, setUser] = useState(null);
  const [userError, setUserError] = useState("");
  const [userLoading, setUserLoading] = useState(true);

  const loadUser = async () => {
    setUserLoading(true);
    setUserError("");
    try { setUser(await api("me")); } catch (requestError) { setUserError(errorMessage(requestError)); } finally { setUserLoading(false); }
  };
  useEffect(() => { loadUser(); }, []);

  const profile = user?.profile;
  const attempts = home?.attempts || [];
  const completed = attempts.filter((attempt) => typeof attempt.score === "number");
  const displayName = profile?.full_name || user?.email?.split("@")[0] || "Student";
  const initials = initialsFor(profile?.full_name, user?.email);
  const profileKind = user?.role === "teacher" ? "TEACHER PROFILE" : user?.role === "admin" || user?.role === "super_admin" ? "STAFF PROFILE" : "STUDENT PROFILE";

  return (
    <AppShell title="Profile">
      {userError ? <WorkspaceError error={userError} onRetry={loadUser} /> : loading || userLoading || !user ? <DataSkeleton variant="list" count={3} label="Loading your academic identity" /> : error ? <WorkspaceError error={error} onRetry={refresh} /> : <>
        {!profile && <div className="integration-banner profile-incomplete"><UserRound size={18} /><div><strong>Complete your academic profile</strong><p>Your account works, but your name, class, institute, and profile picture are not set yet.</p></div><Link className="button button-small button-outline" href="/profile/edit">Complete profile <ArrowRight size={13} /></Link></div>}
        <section className="profile-header">
          <div className="profile-avatar">{profile?.avatar ? <img src={profile.avatar} alt={`${displayName} profile picture`} /> : initials}</div>
          <div className="profile-identity"><div className="eyebrow"><span />{profileKind}</div><h2>{displayName}</h2><p className="profile-username">{profile?.username ? `@${profile.username}` : "Username not set"}</p><p>{user.email}</p><div className="profile-badges"><span className="badge success"><ShieldCheck size={12} /> VERIFIED ACCOUNT</span>{profile?.class_name && <span className="badge">{profile.class_name}</span>}</div></div>
          <Link className="button button-outline" href="/profile/edit">Edit profile <ArrowRight size={14} /></Link>
        </section>
        {profile?.bio && <section className="profile-bio"><span>ABOUT</span><p>{profile.bio}</p></section>}
        {profile?.username && <div className="integration-banner profile-public-link"><ShieldCheck size={18} /><div><strong>Your public profile is {profile.public_visible ? "enabled" : "disabled"}.</strong><p>Choose exactly which academic fields are shared. Email and private attempt details always stay private.</p></div><Link className="button button-small button-outline" href={profile.public_visible ? `/profile/${profile.username}` : "/profile/edit"}>{profile.public_visible ? "View public page" : "Manage public profile"} <ArrowRight size={13} /></Link></div>}
        <div className="metric-grid">
          <div className="metric-card"><div className="metric-label">EXAMINATIONS</div><div className="metric-value">{completed.length}</div><div className="metric-note">Completed attempts</div></div>
          <div className="metric-card"><div className="metric-label">COLLECTIONS</div><div className="metric-value">{home.collections.length}</div><div className="metric-note">Private question collections</div></div>
          <div className="metric-card"><div className="metric-label">BEST SCORE</div><div className="metric-value">{completed.length ? Math.max(...completed.map((attempt) => attempt.score)).toFixed(1) : "—"}</div><div className="metric-note">Personal best</div></div>
          <div className="metric-card"><div className="metric-label">PROFILE STATUS</div><div className="metric-value profile-status-value">{profile ? "Ready" : "Setup"}</div><div className="metric-note">{profile ? "Academic details saved" : "Details need attention"}</div></div>
        </div>
        <div className="dashboard-grid">
          <section className="panel"><div className="panel-head"><h3>Academic identity</h3><UserRound size={16} /></div><div className="panel-body profile-details">
            <div><UserRound size={15} /><span><small>Full name</small><strong>{profile?.full_name || "Not provided"}</strong></span></div>
            <div><GraduationCap size={15} /><span><small>Class / year</small><strong>{profile?.class_name || "Not provided"}</strong></span></div>
            <div><GraduationCap size={15} /><span><small>Institute</small><strong>{profile?.institute || "Not provided"}</strong></span></div>
            <div><UserRound size={15} /><span><small>Username</small><strong>{profile?.username ? `@${profile.username}` : "Not provided"}</strong></span></div>
            <div><CalendarDays size={15} /><span><small>Member since</small><strong>{formatDate(profile?.created_at)}</strong></span></div>
            <div><Mail size={15} /><span><small>Account email</small><strong>{user.email}</strong></span></div>
          </div></section>
          <div className="dashboard-stack">
            <section className="panel"><div className="panel-head"><h3>Examination history</h3><span>PRIVATE BY DEFAULT</span></div><div className="panel-body activity-list">{attempts.length ? attempts.slice(0, 5).map((attempt) => <Link className="activity-row" href={`/exam/${attempt.id}`} key={attempt.id}><span className="activity-icon"><BookOpen size={15} /></span><div><strong>{attempt.title}</strong><span>{typeof attempt.score === "number" ? "Completed attempt" : "Attempt in progress"}</span></div><span>{typeof attempt.score === "number" ? `${attempt.score} pts` : "Resume"}</span></Link>) : <div className="empty-state compact-empty"><BookOpen size={25} /><h3>No examination history yet</h3><p>Your attempts will appear here after you begin practising.</p></div>}</div></section>
            <section className="panel integration-panel"><div className="panel-head"><h3>Privacy</h3><ShieldCheck size={16} /></div><div className="panel-body"><ShieldCheck size={22} /><p>{profile?.public_visible ? "Your selected academic fields and aggregate results are available on your public profile." : "Your profile is private. You can opt in field by field from the profile editor."}</p><Link className="text-link" href="/profile/edit">Manage privacy controls <ArrowRight size={13} /></Link></div></section>
          </div>
        </div>
      </>}
    </AppShell>
  );
}

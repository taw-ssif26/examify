"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Award, BookOpen, Mail, ShieldCheck, UserRound } from "lucide-react";
import AppShell, { WorkspaceError } from "@/components/AppShell";
import { LoadingBlock } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import useHome from "@/lib/useHome";

export default function Profile() {
  const { home, error, loading, refresh } = useHome();
  const [user, setUser] = useState(null);
  const [userError, setUserError] = useState("");
  useEffect(() => { api("me").then(setUser).catch((requestError) => setUserError(errorMessage(requestError))); }, []);
  const attempts = home?.attempts || [];
  const completed = attempts.filter((attempt) => typeof attempt.score === "number");
  const initials = user?.email?.slice(0, 2).toUpperCase() || "EK";

  return (
    <AppShell title="Profile">
      {userError ? <WorkspaceError error={userError} onRetry={() => window.location.reload()} /> : loading || !user ? <LoadingBlock label="Loading your academic identity" /> : error ? <WorkspaceError error={error} onRetry={refresh} /> : <>
        <section className="profile-header"><div className="profile-avatar">{initials}</div><div><div className="eyebrow"><span />STUDENT PROFILE</div><h2>{user.email.split("@")[0]}</h2><p>{user.email}</p><span className="badge emerald"><ShieldCheck size={12} /> VERIFIED ACCOUNT</span></div><Link className="button button-outline" href="/settings">Account settings <ArrowRight size={14} /></Link></section>
        <div className="metric-grid"><div className="metric-card"><div className="metric-label">EXAMINATIONS</div><div className="metric-value">{completed.length}</div><div className="metric-note">Completed attempts</div></div><div className="metric-card"><div className="metric-label">COLLECTIONS</div><div className="metric-value">{home.collections.length}</div><div className="metric-note">Private question collections</div></div><div className="metric-card"><div className="metric-label">BEST SCORE</div><div className="metric-value">{completed.length ? Math.max(...completed.map((attempt) => attempt.score)).toFixed(1) : "—"}</div><div className="metric-note">Personal best</div></div><div className="metric-card"><div className="metric-label">LEVEL / XP</div><div className="metric-value">—</div><div className="metric-note">Profile API integration</div></div></div>
        <div className="dashboard-grid"><section className="panel"><div className="panel-head"><h3>Public examination history</h3><span>PRIVATE BY DEFAULT</span></div><div className="panel-body activity-list">{attempts.length ? attempts.slice(0, 5).map((attempt) => <Link className="activity-row" href={`/exam/${attempt.id}`} key={attempt.id}><span className="activity-icon"><BookOpen size={15} /></span><div><strong>{attempt.title}</strong><span>{typeof attempt.score === "number" ? "Completed attempt" : "Attempt in progress"}</span></div><span>{typeof attempt.score === "number" ? `${attempt.score} pts` : "Resume"}</span></Link>) : <div className="empty-state compact-empty"><BookOpen size={25} /><h3>No public history yet</h3><p>Your examination history is private until you choose to share it.</p></div>}</div></section><div className="dashboard-stack"><section className="panel"><div className="panel-head"><h3>Academic identity</h3><UserRound size={16} /></div><div className="panel-body profile-details"><div><Mail size={15} /><span><small>Account email</small><strong>{user.email}</strong></span></div><div><Award size={15} /><span><small>Member since</small><strong>Not tracked by current API</strong></span></div></div></section><section className="panel integration-panel"><div className="panel-head"><h3>Privacy controls</h3><span>API INTEGRATION</span></div><div className="panel-body"><ShieldCheck size={22} /><p>Public profile visibility, bio, academic information, and selective history sharing will be configurable when the profile API is connected.</p></div></section></div></div>
      </>}
    </AppShell>
  );
}

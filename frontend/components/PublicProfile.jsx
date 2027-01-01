"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, BookOpen, GraduationCap, ShieldCheck, UserRound } from "lucide-react";
import AppShell from "@/components/AppShell";
import { DataSkeleton, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export default function PublicProfile() {
  const params = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api(`public/profiles/${encodeURIComponent(params.username)}`).then(setData).catch((requestError) => setError(errorMessage(requestError))).finally(() => setLoading(false));
  }, [params.username]);
  const profile = data?.profile;
  return <AppShell title="Public profile" allowAnonymous>
    {loading ? <DataSkeleton variant="list" count={2} label="Loading public profile" /> : error ? <div className="panel"><div className="panel-body"><StatusMessage>{error}</StatusMessage><Link className="button button-outline" href="/">Return to EXAMIFY</Link></div></div> : profile && <>
      <section className="profile-header public-profile-header"><div className="profile-avatar">{profile.avatar ? <img src={profile.avatar} alt={`${profile.full_name} profile picture`} /> : <UserRound size={30} />}</div><div className="profile-identity"><div className="eyebrow"><span />EXAMIFY / PUBLIC PROFILE</div><h2>{profile.full_name}</h2><p className="profile-username">@{profile.username}</p><div className="profile-badges"><span className="badge success"><ShieldCheck size={12} /> VERIFIED STUDENT</span>{profile.class_name && <span className="badge">{profile.class_name}</span>}</div></div><Link className="button button-primary" href="/register">Join EXAMIFY <ArrowRight size={14} /></Link></section>
      <section className="profile-bio"><span>ABOUT</span><p>{profile.bio || "This student has chosen to share a public EXAMIFY learning profile."}</p></section>
      <div className="metric-grid"><div className="metric-card"><div className="metric-label">COMPLETED</div><div className="metric-value">{data.stats.completed_attempts}</div><div className="metric-note">Public aggregate attempts</div></div><div className="metric-card"><div className="metric-label">BEST SCORE</div><div className="metric-value">{data.stats.best_score ?? "—"}</div><div className="metric-note">Aggregate personal best</div></div><div className="metric-card"><div className="metric-label">AVERAGE</div><div className="metric-value">{data.stats.average_score ?? "—"}</div><div className="metric-note">Across recent public results</div></div><div className="metric-card"><div className="metric-label">MEMBER SINCE</div><div className="metric-value profile-status-value">{profile.created_at ? new Date(profile.created_at).getFullYear() : "—"}</div><div className="metric-note">EXAMIFY academic identity</div></div></div>
      <div className="dashboard-grid"><section className="panel"><div className="panel-head"><h3>Academic identity</h3><GraduationCap size={16} /></div><div className="panel-body profile-details"><div><GraduationCap size={15} /><span><small>Institute</small><strong>{profile.institute || "Not shared"}</strong></span></div><div><BookOpen size={15} /><span><small>Class / year</small><strong>{profile.class_name || "Not shared"}</strong></span></div></div></section><section className="panel"><div className="panel-head"><h3>Recent public results</h3><span>AGGREGATES ONLY</span></div><div className="panel-body activity-list">{data.recent_attempts.length ? data.recent_attempts.map((attempt, index) => <div className="activity-row" key={`${attempt.title}-${index}`}><span className="activity-icon"><BookOpen size={15} /></span><div><strong>{attempt.title}</strong><span>{attempt.completed_at ? new Date(attempt.completed_at).toLocaleDateString() : "Completed"}</span></div><span>{attempt.score ?? "—"} pts</span></div>) : <p className="field-hint">No public result aggregates are available yet.</p>}</div></section></div>
      <div className="modal-note">Only fields explicitly enabled by this student are shown. Email addresses, passwords, answers, and private examination content are never public.</div>
    </>}
  </AppShell>;
}

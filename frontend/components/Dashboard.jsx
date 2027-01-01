"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, BrainCircuit, FolderOpen, LayoutGrid, Plus, Target } from "lucide-react";
import AppShell, { WorkspaceError } from "@/components/AppShell";
import { DataSkeleton, StatusMessage } from "@/components/ui";
import useHome from "@/lib/useHome";
import { api, errorMessage } from "@/lib/api";

function formatDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDuration(seconds) {
  if (seconds == null) return "—";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.round(seconds % 60);
  if (minutes < 60) return `${minutes}m${remaining ? ` ${remaining}s` : ""}`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** A real, accessible attempt list rather than a decorative chart. */
export function ScoreChart({ attempts }) {
  const completed = attempts.filter((attempt) => typeof attempt.score === "number").reverse();
  if (!completed.length) return <div className="empty-state compact-empty"><BrainCircuit size={25} strokeWidth={1.3} /><h3>Your trend will take shape</h3><p>Complete an examination to see a real score here.</p></div>;
  return <div className="score-trend-list" aria-label="Scores across completed examinations">{completed.slice(-6).map((attempt) => <div className="score-trend-row" key={attempt.id}><div><strong>{attempt.title}</strong><span>{formatDate(attempt.completed_at)}</span></div><span className="score-trend-value">{attempt.score} <small>pts</small></span></div>)}</div>;
}

export default function Dashboard() {
  const { home, error, loading, refresh } = useHome();
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState("");
  const [user, setUser] = useState(null);

  const loadAnalytics = async () => {
    setAnalyticsError("");
    try { setAnalytics(await api("analytics")); }
    catch (requestError) { setAnalyticsError(errorMessage(requestError)); }
  };

  useEffect(() => {
    loadAnalytics();
    api("me").then(setUser).catch(() => setUser(null));
  }, []);

  const attempts = home?.attempts || [];
  const collections = home?.collections || [];
  const completed = attempts.filter((attempt) => typeof attempt.score === "number");
  const scores = completed.map((attempt) => attempt.score);
  const average = analytics?.summary?.average_score ?? (scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null);
  const best = analytics?.summary?.best_score ?? (scores.length ? Math.max(...scores) : null);
  const averageTime = analytics?.summary?.average_duration_seconds ?? (completed.length ? completed.reduce((sum, attempt) => sum + (attempt.duration_seconds || 0), 0) / completed.length : null);
  const firstName = user?.profile?.full_name?.split(/\s+/)[0] || user?.email?.split("@")[0];

  return <AppShell title="Overview">
    {loading ? <DataSkeleton variant="list" count={3} label="Loading your dashboard" /> : error ? <WorkspaceError error={error} onRetry={refresh} /> : <>
      <div className="page-heading"><div><div className="eyebrow"><span />YOUR PREPARATION / OVERVIEW</div><h2>Welcome back{firstName ? `, ${firstName}` : ""}.</h2><p>A clear view of your practice, examinations, and progress.</p></div><Link className="button button-primary" href="/practice"><Plus size={15} /> Start practising</Link></div>
      <section className="dashboard-welcome"><div><div className="real-data-label"><i />YOUR REAL WORKSPACE</div><h2>Make every attempt count.</h2><p>{completed.length ? `${completed.length} completed ${completed.length === 1 ? "attempt" : "attempts"} and ${collections.length} question ${collections.length === 1 ? "collection" : "collections"}. Keep building momentum.` : "Choose a public question bank or create your first examination to begin."}</p></div><div className="dashboard-welcome-actions"><Link className="button button-outline" href="/exams"><LayoutGrid size={15} /> Explore examinations</Link><Link className="button button-ghost" href="/question-bank">Create a question <ArrowRight size={14} /></Link></div></section>
      <div className="metric-grid">
        <div className="metric-card"><div className="metric-label">COMPLETED</div><div className="metric-value">{completed.length}</div><div className="metric-note">Server-scored attempts</div></div>
        <div className="metric-card"><div className="metric-label">AVERAGE SCORE</div><div className="metric-value">{average == null ? "—" : Number(average).toFixed(1)}</div><div className="metric-note">Across completed attempts</div></div>
        <div className="metric-card"><div className="metric-label">BEST SCORE</div><div className="metric-value">{best == null ? "—" : Number(best).toFixed(1)}</div><div className="metric-note">Your personal best</div></div>
        <div className="metric-card"><div className="metric-label">AVG. TIME</div><div className="metric-value">{averageTime == null ? "—" : formatDuration(averageTime)}</div><div className="metric-note">Per completed attempt</div></div>
      </div>
      <div className="dashboard-entry-grid">
        <Link className="dashboard-entry" href="/practice"><BookOpen size={21} /><h3>Practise with purpose</h3><p>Build a focused set from real public question banks.</p><span>Open practice browser <ArrowRight size={13} /></span></Link>
        <Link className="dashboard-entry" href="/exams"><LayoutGrid size={21} /><h3>Take an examination</h3><p>Configure a real attempt with a clear timer and navigation.</p><span>Explore examinations <ArrowRight size={13} /></span></Link>
        <Link className="dashboard-entry" href="/question-bank"><FolderOpen size={21} /><h3>Build your library</h3><p>Import or write questions for your own collections.</p><span>Open question bank <ArrowRight size={13} /></span></Link>
      </div>
      <StatusMessage>{analyticsError}</StatusMessage>
      <div className="dashboard-grid">
        <div className="dashboard-stack">
          <section className="panel"><div className="panel-head"><h3>Recent results</h3><span className="real-data-label"><i />REAL ATTEMPT DATA</span></div><div className="panel-body"><ScoreChart attempts={attempts} /></div></section>
          <section className="panel"><div className="panel-head"><h3>Recent activity</h3><Link className="text-link" href="/performance">View performance <ArrowRight size={14} /></Link></div><div className="panel-body activity-list">
            {attempts.length ? attempts.slice(0, 5).map((attempt) => <Link className="activity-row" href={`/exam/${attempt.id}`} key={attempt.id}><span className="activity-icon"><BookOpen size={15} /></span><div><strong>{attempt.title}</strong><span>{formatDate(attempt.completed_at)} · {typeof attempt.score === "number" ? "Completed" : "In progress"}</span></div><span>{typeof attempt.score === "number" ? `${attempt.score} pts` : "Resume"}</span></Link>) : <div className="empty-state compact-empty"><Target size={25} strokeWidth={1.3} /><h3>No attempts yet</h3><p>Your recent examination results will appear here.</p><Link className="button button-outline" href="/exams">Explore examinations</Link></div>}
          </div></section>
        </div>
        <div className="dashboard-stack">
          <section className="panel"><div className="panel-head"><h3>Continue practising</h3><span>{collections.length} READY</span></div><div className="panel-body activity-list">
            {collections.length ? collections.slice(0, 4).map((collection) => <Link className="activity-row" href={`/exams?collection=${collection.id}`} key={collection.id}><span className="activity-icon"><FolderOpen size={15} /></span><div><strong>{collection.title}</strong><span>{collection.count} {collection.count === 1 ? "question" : "questions"} in collection</span></div><span>Start <ArrowRight size={13} /></span></Link>) : <div className="empty-state compact-empty"><FolderOpen size={25} strokeWidth={1.3} /><h3>Build your first collection</h3><p>Import validated JSON questions to create an examination.</p><Link className="button button-outline" href="/question-bank">Open question bank</Link></div>}
          </div></section>
          <section className="panel integration-panel"><div className="panel-head"><h3>Topic performance</h3><BrainCircuit size={16} /></div><div className="panel-body">{analytics?.topics?.length ? <><p>Question-level accuracy from your completed attempts.</p><div className="topic-chips">{analytics.topics.slice(0, 3).map((topic) => <span key={topic.topic}>{topic.topic} · {topic.accuracy}%</span>)}</div><Link className="text-link" href="/performance">Open full analytics <ArrowRight size={13} /></Link></> : <p>Complete an examination to unlock topic accuracy and timing insights.</p>}</div></section>
        </div>
      </div>
    </>}
  </AppShell>;
}

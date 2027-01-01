"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, BrainCircuit, FolderOpen, Plus, Target, Trophy } from "lucide-react";
import AppShell, { WorkspaceError } from "@/components/AppShell";
import { DataSkeleton } from "@/components/ui";
import useHome from "@/lib/useHome";
import { api } from "@/lib/api";

export function ScoreChart({ attempts }) {
  const completed = attempts.filter((attempt) => typeof attempt.score === "number").reverse();
  if (completed.length < 2) return <div className="empty-state compact-empty"><BrainCircuit size={25} strokeWidth={1.3} /><h3>Your trend will take shape</h3><p>Complete two examinations to see a real score trend here.</p></div>;
  const values = completed.map((attempt) => attempt.score);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);
  const range = max - min || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${92 - ((value - min) / range) * 76}`).join(" ");
  return (
    <div className="score-chart" aria-label="Score trend across completed examinations">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Score trend across completed examinations">
        <defs><linearGradient id="score-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2b8050" stopOpacity=".3" /><stop offset="1" stopColor="#2b8050" stopOpacity="0" /></linearGradient></defs>
        <polygon points={`0,100 ${points} 100,100`} fill="url(#score-fill)" />
        <polyline points={points} fill="none" stroke="#62b983" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="chart-labels"><span>FIRST ATTEMPT</span><span>LATEST ATTEMPT</span></div>
    </div>
  );
}

export default function Dashboard() {
  const { home, error, loading, refresh } = useHome();
  const [analytics, setAnalytics] = useState(null);
  useEffect(() => { api("analytics").then(setAnalytics).catch(() => setAnalytics(null)); }, []);
  const attempts = home?.attempts || [];
  const collections = home?.collections || [];
  const completed = attempts.filter((attempt) => typeof attempt.score === "number");
  const scores = completed.map((attempt) => attempt.score);
  const average = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
  const best = scores.length ? Math.max(...scores) : null;

  return (
    <AppShell title="Overview">
      {loading ? <DataSkeleton variant="list" count={3} label="Loading your dashboard" /> : error ? <WorkspaceError error={error} onRetry={refresh} /> : (
        <>
          <div className="page-heading"><div><div className="eyebrow"><span />STUDENT CONTROL CENTRE</div><h2>Welcome back.</h2><p>Your academic workspace, examinations, and progress in one place.</p></div><Link className="button button-primary" href="/question-bank"><Plus size={15} /> New examination</Link></div>
          <section className="welcome-banner"><h2>Make every attempt count.</h2><p>{completed.length ? `${completed.length} completed ${completed.length === 1 ? "attempt" : "attempts"} and ${collections.length} question ${collections.length === 1 ? "collection" : "collections"}. Keep building momentum.` : "Import your first question collection and begin a focused examination session."}</p></section>
          <div className="metric-grid">
            <div className="metric-card"><div className="metric-label">ATTEMPTS</div><div className="metric-value">{completed.length}</div><div className="metric-note">Completed examinations</div></div>
            <div className="metric-card"><div className="metric-label">AVERAGE SCORE</div><div className="metric-value">{average == null ? "—" : average.toFixed(1)}</div><div className="metric-note">Across completed attempts</div></div>
            <div className="metric-card"><div className="metric-label">BEST SCORE</div><div className="metric-value">{best == null ? "—" : best.toFixed(1)}</div><div className="metric-note">Your personal best</div></div>
            <div className="metric-card"><div className="metric-label">COLLECTIONS</div><div className="metric-value">{collections.length}</div><div className="metric-note">Ready to practise</div></div>
          </div>
          <div className="dashboard-grid">
            <div className="dashboard-stack">
              <section className="panel"><div className="panel-head"><h3>Performance overview</h3><span>REAL ATTEMPT DATA</span></div><div className="panel-body"><ScoreChart attempts={attempts} /></div></section>
              <section className="panel"><div className="panel-head"><h3>Recent results</h3><Link className="text-link" href="/performance">View performance <ArrowRight size={14} /></Link></div><div className="panel-body activity-list">
                {attempts.length ? attempts.slice(0, 5).map((attempt) => <Link className="activity-row" href={`/exam/${attempt.id}`} key={attempt.id}><span className="activity-icon"><BookOpen size={15} /></span><div><strong>{attempt.title}</strong><span>{typeof attempt.score === "number" ? "Completed examination" : "Examination in progress"}</span></div><span>{typeof attempt.score === "number" ? `${attempt.score} pts` : "Resume"}</span></Link>) : <div className="empty-state compact-empty"><Target size={25} strokeWidth={1.3} /><h3>No attempts yet</h3><p>Your recent examination results will appear here.</p><Link className="button button-outline" href="/exams">Explore examinations</Link></div>}
              </div></section>
            </div>
            <div className="dashboard-stack">
              <section className="panel"><div className="panel-head"><h3>Continue practising</h3><span>{collections.length} READY</span></div><div className="panel-body activity-list">
                {collections.length ? collections.slice(0, 4).map((collection) => <Link className="activity-row" href={`/exams?collection=${collection.id}`} key={collection.id}><span className="activity-icon"><FolderOpen size={15} /></span><div><strong>{collection.title}</strong><span>{collection.count} questions in collection</span></div><span>Start <ArrowRight size={13} /></span></Link>) : <div className="empty-state compact-empty"><FolderOpen size={25} strokeWidth={1.3} /><h3>Build your first collection</h3><p>Import validated JSON questions to create an examination.</p><Link className="button button-outline" href="/question-bank">Open question bank</Link></div>}
              </div></section>
              <section className="panel"><div className="panel-head"><h3>Next milestone</h3><Trophy size={16} /></div><div className="panel-body"><div className="progress-label"><span>{completed.length >= 5 ? "Momentum builder" : completed.length >= 1 ? "First steps" : "Opening move"}</span><span>{completed.length} / 5 attempts</span></div><div className="progress-track"><span style={{ width: `${Math.min(completed.length / 5 * 100, 100)}%` }} /></div><p className="field-hint milestone-copy">{completed.length >= 5 ? "You have completed five attempts. Keep reviewing your weak topics." : `Complete ${5 - completed.length} more ${5 - completed.length === 1 ? "attempt" : "attempts"} to reach the next milestone.`}</p></div></section>
              <section className="panel integration-panel"><div className="panel-head"><h3>Personal intelligence</h3><span>LIVE TOPICS</span></div><div className="panel-body"><BrainCircuit size={22} strokeWidth={1.3} />{analytics?.topics?.length ? <><p>Your strongest current focus areas are based on real question-level accuracy.</p><div className="topic-chips">{analytics.topics.slice(0, 3).map((topic) => <span key={topic.topic}>{topic.topic} · {topic.accuracy}%</span>)}</div><Link className="text-link" href="/performance">Open full analytics <ArrowRight size={13} /></Link></> : <p>Complete an examination to unlock topic accuracy and timing insights.</p>}</div></section>
            </div>
          </div>
        </>
      )}
    </AppShell>
  );
}

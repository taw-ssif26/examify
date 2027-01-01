"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, BookOpen, BrainCircuit, Clock3, Target, TrendingUp } from "lucide-react";
import AppShell, { WorkspaceError } from "@/components/AppShell";
import { ScoreChart } from "@/components/Dashboard";
import { DataSkeleton, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import useHome from "@/lib/useHome";

export default function Performance() {
  const { home, error, loading, refresh } = useHome();
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState("");
  const loadAnalytics = async () => {
    setAnalyticsError("");
    try { setAnalytics(await api("analytics")); } catch (requestError) { setAnalyticsError(errorMessage(requestError)); }
  };
  useEffect(() => { loadAnalytics(); }, []);
  const attempts = home?.attempts || [];
  const summary = analytics?.summary || {};
  const topics = analytics?.topics || [];

  return <AppShell title="Performance">
    {loading ? <DataSkeleton variant="table" count={5} label="Analysing your performance" /> : error ? <WorkspaceError error={error} onRetry={refresh} /> : <>
      <div className="page-heading"><div><div className="eyebrow"><span />PERFORMANCE INTELLIGENCE</div><h2>See the pattern in your progress.</h2><p>Real topic accuracy, timing, and results from your completed examinations.</p></div><Link className="button button-primary" href="/exams">New attempt <ArrowRight size={15} /></Link></div>
      <StatusMessage>{analyticsError}</StatusMessage>
      <div className="metric-grid"><div className="metric-card"><div className="metric-label">COMPLETED</div><div className="metric-value">{summary.completed ?? 0}</div><div className="metric-note">Server-scored attempts</div></div><div className="metric-card"><div className="metric-label">AVERAGE SCORE</div><div className="metric-value">{summary.average_score == null ? "—" : Number(summary.average_score).toFixed(1)}</div><div className="metric-note">Across all attempts</div></div><div className="metric-card"><div className="metric-label">PERSONAL BEST</div><div className="metric-value">{summary.best_score == null ? "—" : Number(summary.best_score).toFixed(1)}</div><div className="metric-note">Highest recorded score</div></div><div className="metric-card"><div className="metric-label">AVG. TIME</div><div className="metric-value">{summary.average_duration_seconds == null ? "—" : `${Math.round(summary.average_duration_seconds / 60)}m`}</div><div className="metric-note">Per completed attempt</div></div></div>
      <div className="dashboard-grid"><section className="panel"><div className="panel-head"><h3>Score trend</h3><span><TrendingUp size={14} /> REAL DATA</span></div><div className="panel-body"><ScoreChart attempts={attempts} /></div></section><section className="panel"><div className="panel-head"><h3>Topic intelligence</h3><span><BrainCircuit size={14} /> LIVE</span></div><div className="panel-body">{topics.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Topic</th><th>Accuracy</th><th>Correct</th><th>Marks</th></tr></thead><tbody>{topics.map((topic) => <tr key={topic.topic}><td><strong>{topic.topic}</strong></td><td>{topic.accuracy}%</td><td>{topic.correct}/{topic.answered}</td><td>{topic.earned}/{topic.possible}</td></tr>)}</tbody></table></div> : <div className="empty-state compact-empty"><BrainCircuit size={25} /><h3>Complete an attempt to unlock topics</h3><p>Question topics are calculated from your saved snapshots.</p></div>}</div></section></div>
      <section className="panel history-panel"><div className="panel-head"><h3>Examination history</h3><span>{attempts.length} RECORDS</span></div>{attempts.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Examination</th><th>Status</th><th>Score</th><th>Duration</th><th>Action</th></tr></thead><tbody>{attempts.map((attempt) => <tr key={attempt.id}><td><strong>{attempt.title}</strong></td><td><span className={`badge ${typeof attempt.score === "number" ? "emerald" : "gold"}`}>{typeof attempt.score === "number" ? "Completed" : "In progress"}</span></td><td>{typeof attempt.score === "number" ? `${attempt.score} points` : "—"}</td><td>{attempt.duration_seconds == null ? "—" : `${Math.round(attempt.duration_seconds / 60)} min`}</td><td><Link className="text-link" href={`/exam/${attempt.id}`}>{typeof attempt.score === "number" ? "Review" : "Resume"} <ArrowRight size={13} /></Link></td></tr>)}</tbody></table></div> : <div className="panel-body"><div className="empty-state compact-empty"><BarChart3 size={26} /><h3>Your history starts with one attempt</h3><p>Complete an examination and its result will appear here.</p><Link className="button button-outline" href="/exams">Explore examinations</Link></div></div>}</section>
      <div className="performance-notes"><div><Target size={18} /><span><strong>Topic accuracy</strong><small>Calculated from question-level results.</small></span></div><div><Clock3 size={18} /><span><strong>Time management</strong><small>Calculated from server timestamps.</small></span></div></div>
    </>}
  </AppShell>;
}

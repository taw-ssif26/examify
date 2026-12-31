"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, BookOpen, BrainCircuit, Target, TrendingUp } from "lucide-react";
import AppShell, { WorkspaceError } from "@/components/AppShell";
import { ScoreChart } from "@/components/Dashboard";
import { LoadingBlock } from "@/components/ui";
import useHome from "@/lib/useHome";

export default function Performance() {
  const { home, error, loading, refresh } = useHome();
  const attempts = home?.attempts || [];
  const completed = attempts.filter((attempt) => typeof attempt.score === "number");
  const scores = completed.map((attempt) => attempt.score);
  const average = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
  const best = scores.length ? Math.max(...scores) : null;

  return (
    <AppShell title="Performance">
      {loading ? <LoadingBlock label="Analysing your performance" /> : error ? <WorkspaceError error={error} onRetry={refresh} /> : <>
        <div className="page-heading"><div><div className="eyebrow"><span />PERFORMANCE INTELLIGENCE</div><h2>See the pattern in your progress.</h2><p>Real results from your completed examinations, without decorative or invented metrics.</p></div><Link className="button button-primary" href="/exams">New attempt <ArrowRight size={15} /></Link></div>
        <div className="metric-grid"><div className="metric-card"><div className="metric-label">COMPLETED</div><div className="metric-value">{completed.length}</div><div className="metric-note">Server-scored attempts</div></div><div className="metric-card"><div className="metric-label">AVERAGE SCORE</div><div className="metric-value">{average == null ? "—" : average.toFixed(1)}</div><div className="metric-note">Across all attempts</div></div><div className="metric-card"><div className="metric-label">PERSONAL BEST</div><div className="metric-value">{best == null ? "—" : best.toFixed(1)}</div><div className="metric-note">Highest recorded score</div></div><div className="metric-card"><div className="metric-label">COLLECTIONS</div><div className="metric-value">{home?.collections.length || 0}</div><div className="metric-note">Available for practice</div></div></div>
        <div className="dashboard-grid"><section className="panel"><div className="panel-head"><h3>Score trend</h3><span><TrendingUp size={14} /> REAL DATA</span></div><div className="panel-body"><ScoreChart attempts={attempts} /></div></section><section className="panel integration-panel"><div className="panel-head"><h3>Topic intelligence</h3><span>API INTEGRATION</span></div><div className="panel-body"><BrainCircuit size={25} strokeWidth={1.3} /><h3>Weak and strong topics</h3><p>Question-level topic analytics are not present in the current attempt response. This panel will populate when that API is available.</p><div className="integration-lines"><span /><span /><span /></div></div></section></div>
        <section className="panel history-panel"><div className="panel-head"><h3>Examination history</h3><span>{attempts.length} RECORDS</span></div>{attempts.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Examination</th><th>Status</th><th>Score</th><th>Action</th></tr></thead><tbody>{attempts.map((attempt) => <tr key={attempt.id}><td><strong>{attempt.title}</strong></td><td><span className={`badge ${typeof attempt.score === "number" ? "emerald" : "gold"}`}>{typeof attempt.score === "number" ? "Completed" : "In progress"}</span></td><td>{typeof attempt.score === "number" ? `${attempt.score} points` : "—"}</td><td><Link className="text-link" href={`/exam/${attempt.id}`}>{typeof attempt.score === "number" ? "Review" : "Resume"} <ArrowRight size={13} /></Link></td></tr>)}</tbody></table></div> : <div className="panel-body"><div className="empty-state compact-empty"><BarChart3 size={26} /><h3>Your history starts with one attempt</h3><p>Complete an examination and its result will appear here.</p><Link className="button button-outline" href="/exams">Explore examinations</Link></div></div>}</section>
        <div className="performance-notes"><div><Target size={18} /><span><strong>Accuracy trends</strong><small>Available with question-level analytics.</small></span></div><div><BookOpen size={18} /><span><strong>Time management</strong><small>Available with attempt timing metadata.</small></span></div></div>
      </>}
    </AppShell>
  );
}

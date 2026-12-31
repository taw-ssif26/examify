"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Trophy, Users } from "lucide-react";
import AppShell from "@/components/AppShell";
import { LoadingBlock, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { arenaPreviews } from "@/lib/preview-data";

export default function Leaderboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState("all");

  const load = async () => {
    setError("");
    try { setData(await api("leaderboard")); } catch (requestError) { setError(errorMessage(requestError)); }
  };
  useEffect(() => { load(); }, []);
  const students = data?.students || [];
  const periodPreview = period !== "all";

  return (
    <AppShell title="Leaderboard" allowAnonymous>
      <div className="page-heading"><div><div className="eyebrow"><span />THE ARENA / RANKINGS</div><h2>Mastery, made visible.</h2><p>Anonymous rankings calculated from completed, server-scored attempts.</p></div><span className="badge emerald"><Trophy size={12} /> LIVE API</span></div>
      <div className="arena-leader-layout">
        <section className="panel">
          <div className="panel-head"><h3>Global leaderboard</h3><div className="mode-tabs"><button type="button" className={period === "all" ? "active" : ""} onClick={() => setPeriod("all")}>All time</button><button type="button" className={period === "weekly" ? "active" : ""} onClick={() => setPeriod("weekly")}>Weekly</button><button type="button" className={period === "monthly" ? "active" : ""} onClick={() => setPeriod("monthly")}>Monthly</button></div></div>
          {!data && !error ? <LoadingBlock label="Loading server-scored rankings" /> : error ? <div className="panel-body"><StatusMessage>{error}</StatusMessage><button className="button button-outline" type="button" onClick={load}>Try again</button></div> : periodPreview ? <div className="panel-body"><div className="empty-state compact-empty"><Trophy size={27} /><h3>{period === "weekly" ? "Weekly" : "Monthly"} rankings need timestamps</h3><p>The current API stores completed attempts but not their completion dates. No period totals are fabricated.</p><button className="button button-outline" type="button" onClick={() => setPeriod("all")}>View all-time rankings</button></div></div> : students.length ? <div className="table-scroll"><table className="data-table leaderboard-table"><thead><tr><th>Rank</th><th>Student</th><th>Attempts</th><th>Best score</th><th>Total score</th></tr></thead><tbody>{students.map((student, index) => <tr key={student.id}><td><span className="rank-number">{String(index + 1).padStart(2, "0")}</span></td><td><div className="rank-student"><span className="avatar">{student.name.slice(-2)}</span><strong>{student.name}</strong></div></td><td>{student.attempts}</td><td>{student.best}</td><td>{student.score}</td></tr>)}</tbody></table></div> : <div className="panel-body"><div className="empty-state compact-empty"><Trophy size={27} /><h3>The arena is waiting for its first result</h3><p>Complete an examination to create a real, server-scored ranking.</p><Link className="button button-primary" href="/exams">Enter an examination <ArrowRight size={14} /></Link></div></div>}
        </section>
        <aside className="arena-side"><section className="panel"><div className="panel-head"><h3>Competition desk</h3><span>PREVIEW</span></div><div className="panel-body arena-list">{arenaPreviews.map((item) => <div className="arena-row" key={item.id}><div><strong>{item.title}</strong><span>{item.meta}</span></div><span className="arena-type">{item.type}</span></div>)}<div className="modal-note">Competition scheduling and eligibility require the Arena API. These are format previews, not live events.</div></div></section><section className="panel arena-side-note"><Users size={21} /><h3>Anonymous by design</h3><p>Rankings use student identifiers until public profile names and privacy controls are connected.</p></section></aside>
      </div>
    </AppShell>
  );
}

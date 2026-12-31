"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, Trophy, Users } from "lucide-react";
import AppShell from "@/components/AppShell";
import { LoadingBlock, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

function formatDate(value) {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not scheduled" : date.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export default function Leaderboard() {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [competitions, setCompetitions] = useState([]);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState("all");
  const [busy, setBusy] = useState(null);

  const load = async () => {
    setError("");
    try {
      const [rankings, events] = await Promise.all([api(`leaderboard?period=${period}`), api("competitions?page_size=20")]);
      setData(rankings); setCompetitions(events.competitions || []);
    } catch (requestError) { setError(errorMessage(requestError)); }
  };
  useEffect(() => { load(); }, [period]);
  const students = data?.students || [];

  const enterCompetition = async (competition) => {
    setBusy(competition.id); setError("");
    try {
      if (!competition.registered) await api(`competitions/${competition.id}/register`, {});
      const attempt = await api("attempts", { collection_id: competition.id, minutes: competition.duration_minutes || 30, shuffle: true });
      router.push(`/exam/${attempt.id}`);
    } catch (requestError) { setError(errorMessage(requestError)); setBusy(null); }
  };

  return <AppShell title="Leaderboard" allowAnonymous>
    <div className="page-heading"><div><div className="eyebrow"><span />THE ARENA / RANKINGS</div><h2>Mastery, made visible.</h2><p>Anonymous rankings and live competitions calculated from server-scored attempts.</p></div><span className="badge emerald"><Trophy size={12} /> LIVE API</span></div>
    <StatusMessage>{error}</StatusMessage>
    <div className="arena-leader-layout">
      <section className="panel">
        <div className="panel-head"><h3>Global leaderboard</h3><div className="mode-tabs">{[["all", "All time"], ["weekly", "Weekly"], ["monthly", "Monthly"]].map(([value, label]) => <button key={value} type="button" className={period === value ? "active" : ""} onClick={() => setPeriod(value)}>{label}</button>)}</div></div>
        {!data && !error ? <LoadingBlock label="Loading server-scored rankings" /> : students.length ? <div className="table-scroll"><table className="data-table leaderboard-table"><thead><tr><th>Rank</th><th>Student</th><th>Attempts</th><th>Best score</th><th>Total score</th></tr></thead><tbody>{students.map((student, index) => <tr key={student.id}><td><span className="rank-number">{String(index + 1).padStart(2, "0")}</span></td><td><div className="rank-student"><span className="avatar">{student.name.slice(-2)}</span><strong>{student.name}</strong></div></td><td>{student.attempts}</td><td>{student.best}</td><td>{student.score}</td></tr>)}</tbody></table></div> : <div className="panel-body"><div className="empty-state compact-empty"><Trophy size={27} /><h3>No rankings for this period yet</h3><p>Complete an examination to create a real, server-scored ranking.</p><Link className="button button-primary" href="/exams">Enter an examination <ArrowRight size={14} /></Link></div></div>}
      </section>
      <aside className="arena-side"><section className="panel"><div className="panel-head"><h3>Competition desk</h3><span>LIVE</span></div><div className="panel-body arena-list">{competitions.length ? competitions.map((item) => <div className="arena-row" key={item.id}><div><strong>{item.title}</strong><span><CalendarDays size={12} /> {formatDate(item.starts_at)} — {formatDate(item.ends_at)}</span><span>{item.status} · {item.count} questions</span></div><button className="button button-outline button-small" type="button" disabled={busy === item.id || item.status === "ended"} onClick={() => enterCompetition(item)}>{item.registered ? "Enter" : "Register & enter"}<ArrowRight size={13} /></button></div>) : <div className="empty-state compact-empty"><Trophy size={24} /><h3>No live competitions</h3><p>Published competition schedules will appear here.</p></div>}</div></section><section className="panel arena-side-note"><Users size={21} /><h3>Anonymous by design</h3><p>Rankings use stable student identifiers and aggregate scores. Public profile details require an explicit privacy opt-in.</p></section></aside>
    </div>
  </AppShell>;
}

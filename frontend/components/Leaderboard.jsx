"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, Trophy, Users } from "lucide-react";
import AppShell from "@/components/AppShell";
import { DataSkeleton, Pagination, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const RANK_PAGE_SIZE = 10;
const EVENT_PAGE_SIZE = 5;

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
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [eventPage, setEventPage] = useState(1);

  const load = async () => {
    setLoading(true); setError("");
    try {
      const [rankings, events] = await Promise.all([api(`leaderboard?period=${period}`), api("competitions?page_size=100")]);
      setData(rankings); setCompetitions(events.competitions || []);
    } catch (requestError) { setError(errorMessage(requestError)); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [period]);
  useEffect(() => { setPage(1); setEventPage(1); }, [period]);

  const students = data?.students || [];
  const rankPages = Math.max(1, Math.ceil(students.length / RANK_PAGE_SIZE));
  const currentPage = Math.min(page, rankPages);
  const visibleStudents = students.slice((currentPage - 1) * RANK_PAGE_SIZE, currentPage * RANK_PAGE_SIZE);
  const eventPages = Math.max(1, Math.ceil(competitions.length / EVENT_PAGE_SIZE));
  const currentEventPage = Math.min(eventPage, eventPages);
  const visibleCompetitions = competitions.slice((currentEventPage - 1) * EVENT_PAGE_SIZE, currentEventPage * EVENT_PAGE_SIZE);

  const enterCompetition = async (competition) => {
    setBusy(competition.id); setError("");
    try {
      if (!competition.registered) await api(`competitions/${competition.id}/register`, {});
      const attempt = await api("attempts", { collection_id: competition.id, minutes: competition.duration_minutes || 30, shuffle: true });
      router.push(`/exam/${attempt.id}`);
    } catch (requestError) { setError(errorMessage(requestError)); setBusy(null); }
  };

  return <AppShell title="Leaderboard" allowAnonymous>
    <div className="page-heading"><div><div className="eyebrow"><span />THE ARENA / RANKINGS</div><h2>Mastery, made visible.</h2><p>Anonymous rankings and live competitions calculated from server-scored attempts.</p></div><span className="badge success"><Trophy size={12} /> LIVE API</span></div>
    <StatusMessage>{error}</StatusMessage>
    <div className="arena-leader-layout">
      <section className="panel">
        <div className="panel-head"><h3>Global leaderboard</h3><div className="mode-tabs">{[["all", "All time"], ["weekly", "Weekly"], ["monthly", "Monthly"]].map(([value, label]) => <button key={value} type="button" className={period === value ? "active" : ""} onClick={() => setPeriod(value)}>{label}</button>)}</div></div>
        {loading ? <DataSkeleton variant="table" label="Loading server-scored rankings" /> : students.length ? <>
          <div className="table-scroll"><table className="data-table leaderboard-table"><thead><tr><th>Rank</th><th>Student</th><th>Attempts</th><th>Best score</th><th>Total score</th></tr></thead><tbody>{visibleStudents.map((student, index) => <tr key={student.id}><td><span className="rank-number">{String((currentPage - 1) * RANK_PAGE_SIZE + index + 1).padStart(2, "0")}</span></td><td><div className="rank-student"><span className="avatar">{student.name.slice(-2)}</span><strong>{student.name}</strong></div></td><td>{student.attempts}</td><td>{student.best}</td><td>{student.score}</td></tr>)}</tbody></table></div>
          <Pagination page={currentPage} pages={rankPages} total={students.length} onPage={setPage} label="Leaderboard pagination" />
        </> : <div className="panel-body"><div className="empty-state compact-empty"><Trophy size={27} /><h3>No rankings for this period yet</h3><p>Complete an examination to create a real, server-scored ranking.</p><Link className="button button-primary" href="/exams">Enter an examination <ArrowRight size={14} /></Link></div></div>}
      </section>
      <aside className="arena-side"><section className="panel"><div className="panel-head"><h3>Competition desk</h3><span>LIVE</span></div><div className="panel-body arena-list">{loading ? <DataSkeleton variant="list" count={3} label="Loading competitions" /> : visibleCompetitions.length ? visibleCompetitions.map((item) => <div className="arena-row" key={item.id}><div><strong>{item.title}</strong><span><CalendarDays size={12} /> {formatDate(item.starts_at)} — {formatDate(item.ends_at)}</span><span>{item.status} · {item.count} {item.count === 1 ? "question" : "questions"}</span></div><button className="button button-outline button-small" type="button" disabled={busy === item.id || item.status === "ended"} onClick={() => enterCompetition(item)}>{item.registered ? "Enter" : "Register & enter"}<ArrowRight size={13} /></button></div>) : <div className="empty-state compact-empty"><Trophy size={24} /><h3>No live competitions</h3><p>Published competition schedules will appear here.</p></div>}</div>{!loading && <Pagination page={currentEventPage} pages={eventPages} total={competitions.length} onPage={setEventPage} label="Competitions pagination" />}</section><section className="panel arena-side-note"><Users size={21} /><h3>Anonymous by design</h3><p>Rankings use stable student identifiers and aggregate scores. Public profile details require an explicit privacy opt-in.</p></section></aside>
    </div>
  </AppShell>;
}

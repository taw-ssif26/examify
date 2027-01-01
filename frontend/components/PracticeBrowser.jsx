"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, Clock3, Plus, Search, ShieldCheck } from "lucide-react";
import AppShell from "@/components/AppShell";
import MathText from "@/components/MathText";
import { DataSkeleton, Pagination, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const emptyFilters = { exam: "", subject: "", topic: "", year: "" };

function FilterSelect({ label, value, options, onChange }) {
  return <label className="field practice-filter"><span>{label}</span><select className="input" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}><option value="">All</option>{options.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>;
}

export default function PracticeBrowser() {
  const router = useRouter();
  const [filters, setFilters] = useState(emptyFilters);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [count, setCount] = useState(20);
  const [minutes, setMinutes] = useState(0);
  const [shuffle, setShuffle] = useState(true);
  const [banks, setBanks] = useState([]);
  const [facets, setFacets] = useState({ exams: [], subjects: [], topics: [], years: [] });
  const [questions, setQuestions] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const initialQuery = params.get("q") || "";
    const initialExam = params.get("exam") || "";
    const initialTopic = params.get("topic") || "";
    const initialYear = params.get("year") || "";
    setQuery(initialQuery);
    setSearch(initialQuery);
    if (initialExam || initialTopic || initialYear) setFilters((previous) => ({
      ...previous,
      exam: initialExam || previous.exam,
      topic: initialTopic || previous.topic,
      year: initialYear || previous.year,
    }));
    api("practice/banks").then((data) => {
      if (!active) return;
      setBanks(data.banks || []);
      setFacets(data.facets || facets);
    }).catch((requestError) => active && setError(errorMessage(requestError)));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    Object.entries(filters).forEach(([key, value]) => value && params.set(key, value));
    if (search) params.set("q", search);
    api(`practice/questions?${params.toString()}`).then((data) => {
      if (!active) return;
      setQuestions(data.questions || []);
      setPagination(data.pagination || null);
      if (data.facets) setFacets(data.facets);
    }).catch((requestError) => active && setError(errorMessage(requestError))).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [filters.exam, filters.subject, filters.topic, filters.year, search, page, pageSize]);

  const updateFilter = (key, value) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
    setPage(1);
  };
  const clearFilters = () => {
    setFilters(emptyFilters);
    setQuery("");
    setSearch("");
    setPage(1);
  };
  const selectBank = (exam) => {
    setFilters({ exam, subject: "", topic: "", year: "" });
    setPage(1);
    document.getElementById("practice-browser")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const startPractice = async () => {
    setStarting(true); setError(""); setNotice("");
    try {
      const payload = { count: Number(count), minutes: Number(minutes), shuffle };
      Object.entries(filters).forEach(([key, value]) => { if (value) payload[key] = key === "year" ? Number(value) : value; });
      if (search) payload.q = search;
      const attempt = await api("practice/attempts", payload);
      router.push(`/exam/${attempt.id}`);
    } catch (requestError) {
      setError(errorMessage(requestError));
      setStarting(false);
    }
  };

  return <AppShell title="Practice questions" allowAnonymous>
    <div className="page-heading practice-heading"><div><div className="eyebrow"><span />PUBLIC QUESTION BANKS</div><h2>Practice without limits.</h2><p>Choose an exam, subject, topic, year, or combine them. Search the bank and start a server-scored practice attempt.</p></div><Link className="button button-outline" href="/contribute"><Plus size={15} /> Contribute a question</Link></div>

    <section className="practice-banks" aria-labelledby="practice-banks-heading"><div className="section-inline-heading"><div><div className="eyebrow"><span />PUBLICLY AVAILABLE</div><h3 id="practice-banks-heading">Question banks for every goal.</h3></div><span>{banks.length} LIVE {banks.length === 1 ? "BANK" : "BANKS"}</span></div>
      {banks.length ? <div className="practice-bank-grid">{banks.map((bank) => <article className="practice-bank-card" key={bank.exam}><div className="practice-bank-icon"><BookOpen size={22} /></div><div className="eyebrow">{bank.year_min || "Any"} — {bank.year_max || "Any"}</div><h3>{bank.exam}</h3><p>{bank.count.toLocaleString()} public questions · practice overall or filter by subject, topic, and year.</p><button className="text-link" type="button" onClick={() => selectBank(bank.exam)}>Practice this bank <ArrowRight size={14} /></button></article>)}</div> : <div className="empty-state compact-empty"><BookOpen size={25} /><h3>No public banks yet</h3><p>Approved community questions will appear here.</p><Link className="button button-outline" href="/contribute">Contribute the first question</Link></div>}
    </section>

    <section className="panel practice-browser" id="practice-browser" aria-labelledby="practice-browser-heading"><div className="panel-head"><div><h3 id="practice-browser-heading">Build your practice set</h3><p className="field-hint">Filters can be combined in any order.</p></div><ShieldCheck size={17} /></div><div className="panel-body">
      <form className="practice-search" onSubmit={(event) => { event.preventDefault(); setSearch(query.trim()); setPage(1); }}><div className="input search-input"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search questions, exams, subjects, or topics" aria-label="Search public questions" /></div><button className="button button-outline button-small" type="submit">Search</button></form>
      <div className="practice-filters"><FilterSelect label="Exam" value={filters.exam} options={facets.exams} onChange={(value) => updateFilter("exam", value)} /><FilterSelect label="Subject" value={filters.subject} options={facets.subjects} onChange={(value) => updateFilter("subject", value)} /><FilterSelect label="Topic" value={filters.topic} options={facets.topics} onChange={(value) => updateFilter("topic", value)} /><FilterSelect label="Year" value={filters.year} options={facets.years} onChange={(value) => updateFilter("year", value)} /></div>
      <div className="practice-filter-actions"><button className="text-link" type="button" onClick={clearFilters}>Overall · clear all filters</button><span>{pagination ? `${pagination.total.toLocaleString()} matching questions` : "Loading matches"}{filters.topic ? ` · ${filters.topic}` : ""}</span></div>
      <div className="practice-start-panel"><div className="practice-start-fields"><label className="field"><span>Questions per attempt</span><select className="input" value={count} onChange={(event) => setCount(event.target.value)}>{[10, 20, 50, 100].map((value) => <option key={value} value={value}>{value} questions</option>)}</select></label><label className="field"><span>Time limit (optional)</span><div className="input-with-icon"><Clock3 size={14} /><input className="input" type="number" min="0" max="600" value={minutes} onChange={(event) => setMinutes(event.target.value)} aria-label="Time limit in minutes" /></div></label><label className="checkbox"><input type="checkbox" checked={shuffle} onChange={(event) => setShuffle(event.target.checked)} /> Shuffle questions</label></div><button className="button button-primary" type="button" onClick={startPractice} disabled={starting || loading || !questions.length}>{starting ? "Preparing…" : filters.topic ? "Start topic exam" : "Start filtered practice"}<ArrowRight size={15} /></button></div>
      <p className="field-hint practice-signin-note">Starting practice requires a verified EKJAM account. <Link href="/login">Sign in</Link></p>
      <StatusMessage tone={notice ? "success" : "error"}>{notice || error}</StatusMessage>
      {loading ? <DataSkeleton label="Loading public practice questions" /> : questions.length ? <div className="practice-question-list">{questions.map((question) => <article className="practice-question-card" key={question.id}><div className="practice-question-meta"><span className="badge success">{question.exam}</span>{question.year && <span className="badge warning">{question.year}</span>}<span>{question.subject} · {question.topic}</span></div><h3><MathText text={question.question} /></h3><div className="practice-options">{(question.options || []).map((option) => <span key={option.id}><b>{option.id}</b><MathText text={option.text} /></span>)}</div>{question.sub_topic && <p className="field-hint"><MathText text={question.sub_topic} /></p>}</article>)}</div> : <div className="empty-state compact-empty"><Search size={26} /><h3>No matching public questions</h3><p>Try overall practice, clear a filter, or search another term.</p><button className="button button-outline" type="button" onClick={clearFilters}>Clear filters</button></div>}
      <Pagination page={page} pages={pagination?.pages || 1} total={pagination?.total} onPage={setPage} label="Public practice pagination" />
    </div></section>
  </AppShell>;
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, Plus, Search } from "lucide-react";
import MathText from "@/components/MathText";
import { StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export default function HomePractice() {
  const router = useRouter();
  const [banks, setBanks] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true); setError("");
      try {
        const data = await api("practice/banks");
        if (!active) return;
        const nextBanks = data.banks || [];
        setBanks(nextBanks);
        const featured = nextBanks.find((bank) => bank.exam.toLowerCase().includes("medical")) || nextBanks[0];
        if (featured) {
          const questionData = await api(`practice/questions?exam=${encodeURIComponent(featured.exam)}&page_size=3`);
          if (active) setQuestions(questionData.questions || []);
        } else if (active) setQuestions([]);
      } catch (requestError) {
        if (active) setError(errorMessage(requestError));
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, []);

  const search = (event) => {
    event.preventDefault();
    router.push(`/practice${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}`);
  };
  const featured = banks.find((bank) => bank.exam.toLowerCase().includes("medical")) || banks[0];

  return <section className="landing-section home-practice" id="practice">
    <div className="landing-shell">
      <div className="landing-section-head"><div className="section-heading"><div className="eyebrow"><span />MEDICAL ADMISSION / PUBLIC QUESTION BANK</div><h2>Real questions.<br /><span>Real preparation.</span></h2><p>Explore the medical question bank, search by subject or topic, and practise the actual questions used for admission preparation.</p></div><Link className="text-link" href="/practice">Open full practice browser <ArrowRight size={14} /></Link></div>
      <div className="home-practice-layout">
        <div className="home-practice-copy"><p>Medical admission and community question banks, searchable and filterable by exam, subject, topic, or year.</p><form className="practice-search" onSubmit={search}><div className="input search-input"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search Medical Admission, Biology…" aria-label="Search public question banks" /></div><button className="button button-primary button-small" type="submit">Search</button></form><Link className="button button-outline" href="/contribute"><Plus size={15} /> Contribute a question or JSON bank</Link><p className="field-hint">Student submissions are reviewed before publication.</p></div>
        <div className="home-bank-list">{loading ? <div className="home-bank-loading">Loading medical question banks…</div> : banks.length ? banks.slice(0, 3).map((bank) => <Link className="practice-bank-card home-bank-card" href={`/practice?exam=${encodeURIComponent(bank.exam)}`} key={bank.exam}><div className="practice-bank-icon"><BookOpen size={22} /></div><div className="eyebrow">{bank.year_min || "Any"} — {bank.year_max || "Any"}</div><h3>{bank.exam}</h3><p>{bank.count.toLocaleString()} public questions</p><span className="text-link">Practice this bank <ArrowRight size={13} /></span></Link>) : <div className="empty-state compact-empty"><BookOpen size={24} /><h3>No public banks yet</h3><p>Be the first to contribute a question.</p></div>}</div>
      </div>
      {!loading && questions.length > 0 && <div className="home-question-preview"><div className="home-question-preview-head"><h3>Latest {featured?.exam || "public"} questions</h3><Link className="text-link" href={`/practice?exam=${encodeURIComponent(featured?.exam || "")}`}>View all questions <ArrowRight size={13} /></Link></div><div className="home-question-grid">{questions.map((question) => <article className="home-question-card" key={question.id}><div className="practice-question-meta"><span className="badge success">{question.exam}</span>{question.year && <span className="badge warning">{question.year}</span>}<span>{question.subject} · {question.topic}</span></div><h3><MathText text={question.question} /></h3><div className="practice-options">{(question.options || []).map((option) => <span key={option.id}><b>{option.id}</b><MathText text={option.text} /></span>)}</div></article>)}</div></div>}
      <StatusMessage>{error}</StatusMessage>
    </div>
  </section>;
}

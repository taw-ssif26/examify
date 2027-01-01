"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, Clock3, ShieldCheck } from "lucide-react";
import { StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const emptyFacets = { exams: [], subjects: [], topics: [], years: [] };
const emptyFilters = { exam: "", subject: "", topic: "", year: "" };

function BankSelect({ label, value, options, onChange, placeholder = "All", disabled = false }) {
  return <label className="field practice-filter">
    <span>{label}</span>
    <select className="input" aria-label={label} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      <option value="">{placeholder}</option>
      {options.map((option) => <option key={option} value={option}>{option}</option>)}
    </select>
  </label>;
}

export default function BankTopicExam() {
  const router = useRouter();
  const [facets, setFacets] = useState(emptyFacets);
  const [filters, setFilters] = useState(emptyFilters);
  const [matching, setMatching] = useState(null);
  const [loading, setLoading] = useState(true);
  const [matchLoading, setMatchLoading] = useState(false);
  const [count, setCount] = useState(20);
  const [minutes, setMinutes] = useState(0);
  const [shuffle, setShuffle] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    api("practice/banks").then((data) => {
      if (!active) return;
      const nextFacets = data.facets || emptyFacets;
      setFacets(nextFacets);
      setFilters((previous) => ({ ...previous, exam: previous.exam || nextFacets.exams[0] || "" }));
    }).catch((requestError) => {
      if (active) setError(errorMessage(requestError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const hasFilter = Object.values(filters).some(Boolean);
    if (!hasFilter) {
      setMatching(null);
      setMatchLoading(false);
      return () => { active = false; };
    }
    const params = new URLSearchParams({ page: "1", page_size: "1" });
    Object.entries(filters).forEach(([key, value]) => value && params.set(key, value));
    setMatching(null);
    setMatchLoading(true);
    setError("");
    api(`practice/questions?${params.toString()}`).then((data) => {
      if (active) setMatching(data.pagination || null);
    }).catch((requestError) => {
      if (active) setError(errorMessage(requestError));
    }).finally(() => {
      if (active) setMatchLoading(false);
    });
    return () => { active = false; };
  }, [filters.exam, filters.subject, filters.topic, filters.year]);

  const updateFilter = (key, value) => {
    setFilters((previous) => {
      const next = { ...previous, [key]: value };
      if (key === "exam") return { ...next, subject: "", topic: "", year: "" };
      if (key === "subject") return { ...next, topic: "" };
      return next;
    });
    setMatching(null);
  };

  const start = async () => {
    if (!filters.topic || !matching?.total) return;
    setStarting(true);
    setError("");
    const payload = { count: Number(count), minutes: Number(minutes), shuffle };
    Object.entries(filters).forEach(([key, value]) => {
      if (value) payload[key] = key === "year" ? Number(value) : value;
    });
    try {
      const attempt = await api("practice/attempts", payload);
      router.push(`/exam/${attempt.id}`);
    } catch (requestError) {
      setError(errorMessage(requestError));
      setStarting(false);
    }
  };

  const practiceParams = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => value && practiceParams.set(key, value));
  const practiceHref = `/practice${practiceParams.toString() ? `?${practiceParams.toString()}` : ""}`;
  const canStart = Boolean(filters.topic && matching?.total > 0 && !matchLoading && !loading && !starting);
  const matchText = !filters.topic
    ? "Choose a topic to see matching public questions"
    : matchLoading
      ? "Counting matching questions…"
      : matching
        ? `${matching.total.toLocaleString()} public questions match`
        : "No matching public questions";

  return <section className="panel bank-topic-exam" aria-labelledby="bank-topic-exam-heading">
    <div className="panel-head"><div><h3 id="bank-topic-exam-heading">Start an exam by bank topic</h3><p className="field-hint">Choose a topic from a public question bank and start a server-scored exam.</p></div><BookOpen size={18} /></div>
    <div className="panel-body">
      <div className="practice-filters bank-topic-filters">
        <BankSelect label="Exam" value={filters.exam} options={facets.exams} onChange={(value) => updateFilter("exam", value)} placeholder="Choose an exam" disabled={loading} />
        <BankSelect label="Subject" value={filters.subject} options={facets.subjects} onChange={(value) => updateFilter("subject", value)} disabled={loading} />
        <BankSelect label="Topic" value={filters.topic} options={facets.topics} onChange={(value) => updateFilter("topic", value)} placeholder="Choose a topic" disabled={loading} />
        <BankSelect label="Year" value={filters.year} options={facets.years} onChange={(value) => updateFilter("year", value)} disabled={loading} />
      </div>
      <div className="practice-filter-actions"><span>{matchText}</span><Link className="text-link" href={practiceHref}>Open in practice browser <ArrowRight size={13} /></Link></div>
      <div className="practice-start-panel">
        <div className="practice-start-fields">
          <label className="field"><span>Questions per attempt</span><select className="input" value={count} onChange={(event) => setCount(event.target.value)}>{[10, 20, 50, 100].map((value) => <option key={value} value={value}>{value} questions</option>)}</select></label>
          <label className="field"><span>Time limit (optional)</span><div className="input-with-icon"><Clock3 size={14} /><input className="input" type="number" min="0" max="600" value={minutes} onChange={(event) => setMinutes(event.target.value)} aria-label="Topic exam time limit in minutes" /></div></label>
          <label className="checkbox"><input type="checkbox" checked={shuffle} onChange={(event) => setShuffle(event.target.checked)} /> Shuffle questions</label>
        </div>
        <button className="button button-primary" type="button" onClick={start} disabled={!canStart}>{starting ? "Preparing…" : "Start topic exam"}<ArrowRight size={15} /></button>
      </div>
      <p className="field-hint"><ShieldCheck size={13} /> Only public, classified bank questions are included. Your selected topic is applied when the attempt is created.</p>
      <StatusMessage>{error}</StatusMessage>
    </div>
  </section>;
}

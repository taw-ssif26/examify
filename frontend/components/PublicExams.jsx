"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, Clock3, Search, ShieldCheck } from "lucide-react";
import MathText from "@/components/MathText";
import { DataSkeleton, Modal, Pagination, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export default function PublicExams() {
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true); setError("");
    try {
      const data = await api(`exams?q=${encodeURIComponent(query)}&page=${page}&page_size=6`);
      setItems(data.examinations || []); setPagination(data.pagination);
    } catch (requestError) { setError(errorMessage(requestError)); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [page]);

  const start = async () => {
    if (!selected) return;
    setStarting(true); setError("");
    try {
      const hasSavedConfig = selected.exam_config && Object.keys(selected.exam_config).length > 0;
      const payload = hasSavedConfig
        ? { collection_id: selected.id }
        : { collection_id: selected.id, minutes: selected.duration_minutes || 30, shuffle: true };
      const attempt = await api("attempts", payload);
      router.push(`/exam/${attempt.id}`);
    } catch (requestError) { setError(errorMessage(requestError)); setStarting(false); }
  };

  return <section className="panel public-catalog" aria-labelledby="public-exams-heading">
    <div className="panel-head"><div><h3 id="public-exams-heading">Discover public examinations</h3><p className="field-hint">Real published collections from the EXAMIFY catalog.</p></div><BookOpen size={17} /></div>
    <div className="panel-body">
      <form className="filter-bar" onSubmit={(event) => { event.preventDefault(); setPage(1); load(); }}>
        <div className="input search-input"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search public examinations" aria-label="Search public examinations" /></div>
        <button className="button button-outline button-small" type="submit">Search</button>
      </form>
      {loading ? <DataSkeleton label="Loading the public catalog" /> : error ? <StatusMessage>{error}</StatusMessage> : items.length ? <div className="exam-grid public-exam-grid">{items.map((item) => <article className="exam-card" key={item.id}>
        <div className="exam-card-top"><span className="badge success">PUBLIC</span><span className="badge">{item.difficulty}</span></div>
        <h3><MathText text={item.title} /></h3><p>{item.subject} · {item.owner_name}</p>
        <div className="template-meta"><span><BookOpen size={14} />{item.count} {item.count === 1 ? "question" : "questions"}</span><span><Clock3 size={14} />{item.duration_minutes ? `${item.duration_minutes} min` : "Flexible"}</span></div>
        <div className="exam-card-actions"><button className="button button-outline" type="button" onClick={() => { setSelected(item); setError(""); }}>Details</button><button className="button button-primary" type="button" onClick={() => { setSelected(item); setError(""); }}>Start <ArrowRight size={14} /></button></div>
      </article>)}</div> : <div className="empty-state compact-empty"><ShieldCheck size={25} /><h3>No published examinations yet</h3><p>Teachers can publish a collection from the Question Bank.</p></div>}
      <Pagination page={page} pages={pagination?.pages || 1} total={pagination?.total} onPage={setPage} label="Public examinations pagination" />
    </div>
    <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.title || "Examination details"}>
      {selected && <div className="exam-details"><div className="detail-badges"><span className="badge success">PUBLIC EXAMINATION</span><span className="badge">{selected.count} QUESTIONS</span></div><p><MathText text={selected.description || "A server-scored examination from the EXAMIFY public catalog."} /></p><div className="detail-list"><div><span>Subject</span><strong>{selected.subject}</strong></div><div><span>Created by</span><strong>{selected.owner_name}</strong></div><div><span>Difficulty</span><strong>{selected.difficulty}</strong></div><div><span>Timing</span><strong>{selected.duration_minutes ? `${selected.duration_minutes} minutes` : "Choose when you start"}</strong></div></div><StatusMessage>{error}</StatusMessage><div className="modal-actions"><button className="button button-ghost" type="button" onClick={() => setSelected(null)}>Cancel</button><button className="button button-primary" type="button" onClick={start} disabled={starting}>{starting ? "Starting…" : "Start examination"}<ArrowRight size={15} /></button></div></div>}
    </Modal>
  </section>;
}

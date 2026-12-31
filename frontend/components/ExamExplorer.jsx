"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, ChevronLeft, ChevronRight, Clock3, FileText, LayoutGrid, List, Plus, Search, ShieldCheck } from "lucide-react";
import AppShell, { WorkspaceError } from "@/components/AppShell";
import { LoadingBlock, Modal, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import useHome from "@/lib/useHome";
import PublicExams from "@/components/PublicExams";

const PAGE_SIZE = 6;

export default function ExamExplorer() {
  const router = useRouter();
  const { home, error, loading, refresh } = useHome();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("relevance");
  const [view, setView] = useState("grid");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [config, setConfig] = useState({ count: 0, minutes: 30, shuffle: true });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQuery(params.get("q") || "");
    if (params.get("view") === "mine") setView("list");
  }, []);

  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get("collection"));
    const collection = home?.collections.find((item) => item.id === id);
    if (collection) setSelected(collection);
  }, [home]);

  const filtered = useMemo(() => {
    const collections = home?.collections || [];
    const normalized = query.trim().toLowerCase();
    const result = collections.filter((collection) => !normalized || collection.title.toLowerCase().includes(normalized));
    return [...result].sort((a, b) => {
      if (sort === "name") return a.title.localeCompare(b.title);
      if (sort === "questions") return b.count - a.count;
      return b.id - a.id;
    });
  }, [home, query, sort]);

  useEffect(() => { setPage(1); }, [query, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openDetails = (collection) => {
    setSelected(collection);
    setStartError("");
    setConfig({ count: 0, minutes: 30, shuffle: true });
  };

  const start = async () => {
    if (!selected) return;
    setStarting(true);
    setStartError("");
    try {
      const attempt = await api("attempts", { collection_id: selected.id, ...config, count: Number(config.count), minutes: Number(config.minutes) });
      router.push(`/exam/${attempt.id}`);
    } catch (requestError) {
      setStartError(errorMessage(requestError));
      setStarting(false);
    }
  };

  return (
    <AppShell title="Examinations">
      {loading ? <LoadingBlock label="Loading your examinations" /> : error ? <WorkspaceError error={error} onRetry={refresh} /> : (
        <>
          <div className="page-heading"><div><div className="eyebrow"><span />EXAMINATION EXPLORER</div><h2>Find your next challenge.</h2><p>Search your collections, review the structure, and configure a focused attempt.</p></div><Link className="button button-primary" href="/question-bank"><Plus size={15} /> Create examination</Link></div>
          <div className="preview-notice explorer-notice"><span className="preview-dot" /> Your private collections appear here, with the live public catalog below.</div>
          <div className="filter-bar">
            <div className="input search-input"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search examinations" aria-label="Search examinations" /></div>
            <select className="input" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort examinations"><option value="relevance">Newest first</option><option value="name">Title A–Z</option><option value="questions">Most questions</option></select>
            <div className="view-toggle" aria-label="View style"><button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")} aria-label="Grid view"><LayoutGrid size={16} /></button><button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")} aria-label="List view"><List size={16} /></button></div>
          </div>
          {visible.length ? <div className={view === "grid" ? "exam-grid" : "exam-list"}>{visible.map((collection) => (
            <article className="exam-card" key={collection.id}>
              <div className="exam-card-top"><span className="badge emerald">PRIVATE</span><FileText size={18} strokeWidth={1.3} /></div>
              <h3>{collection.title}</h3><p>Question collection · {collection.count} {collection.count === 1 ? "question" : "questions"}</p>
              <div className="template-meta"><span><BookOpen size={14} />{collection.count} questions</span><span><Clock3 size={14} />Configurable timer</span></div>
              <div className="exam-card-actions"><button className="button button-outline" type="button" onClick={() => openDetails(collection)}>Details</button><button className="button button-primary" type="button" onClick={() => openDetails(collection)}>Start <ChevronRight size={14} /></button></div>
            </article>
          ))}</div> : <div className="empty-state"><Search size={28} strokeWidth={1.3} /><h3>{query ? "No matching examinations" : "Your examination library is ready for its first collection"}</h3><p>{query ? "Try a different search term or clear the current filter." : "Import validated questions in the Question Bank to create your first examination."}</p>{query ? <button className="button button-outline" type="button" onClick={() => setQuery("")}>Clear search</button> : <Link className="button button-primary" href="/question-bank">Open Question Bank</Link>}</div>}
          {filtered.length > PAGE_SIZE && <div className="pagination"><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1}><ChevronLeft size={15} /> Previous</button><span>Page {page} of {pages}</span><button type="button" onClick={() => setPage((current) => Math.min(pages, current + 1))} disabled={page === pages}>Next <ChevronRight size={15} /></button></div>}
        </>
      )}
      <PublicExams />
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.title || "Examination details"} className="exam-details-modal">
        {selected && <div className="exam-details"><div className="detail-badges"><span className="badge emerald">PRIVATE COLLECTION</span><span className="badge">{selected.count} QUESTIONS</span></div><p>Review the examination structure and choose your timing before starting. Your answers are saved as you work.</p><div className="detail-list"><div><span>Creator</span><strong>You</strong></div><div><span>Question source</span><strong>Your question bank</strong></div><div><span>Scoring</span><strong>Server-scored · negative marking supported</strong></div><div><span>Visibility</span><strong>Private to your account</strong></div></div><div className="rules-box"><ShieldCheck size={17} /><p><strong>Before you begin</strong>Keep this tab open. The server authoritatively submits an attempt when its timer expires.</p></div><div className="form-grid exam-config"><div className="field"><label htmlFor="exam-count">Questions</label><input id="exam-count" type="number" min="0" max={selected.count} value={config.count} onChange={(event) => setConfig({ ...config, count: event.target.value })} /><span className="field-hint">0 includes all {selected.count} questions</span></div><div className="field"><label htmlFor="exam-minutes">Duration (minutes)</label><input id="exam-minutes" type="number" min="0" max="600" value={config.minutes} onChange={(event) => setConfig({ ...config, minutes: event.target.value })} /><span className="field-hint">0 for an untimed attempt</span></div><label className="checkbox full"><input type="checkbox" checked={config.shuffle} onChange={(event) => setConfig({ ...config, shuffle: event.target.checked })} /> Shuffle questions and options</label></div><StatusMessage>{startError}</StatusMessage><div className="modal-actions"><button className="button button-ghost" type="button" onClick={() => setSelected(null)}>Cancel</button><button className="button button-primary" type="button" onClick={start} disabled={starting}>{starting ? "Starting…" : "Start examination"}<ChevronRight size={15} /></button></div></div>}
      </Modal>
    </AppShell>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, Clock3, Plus, Search, ShieldCheck } from "lucide-react";
import AppShell from "@/components/AppShell";
import MathText from "@/components/MathText";
import { DataSkeleton, Modal, Pagination, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const PAGE_SIZE = 6;

export default function Templates() {
  const router = useRouter();
  const [templates, setTemplates] = useState([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [page, setPage] = useState(1);

  const load = async () => {
    setLoading(true); setError("");
    try { const data = await api("templates?page_size=100"); setTemplates(data.templates || []); }
    catch (requestError) { setError(errorMessage(requestError)); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const categories = ["All", ...new Set(templates.map((template) => template.subject))];
  const filtered = useMemo(() => templates.filter((template) => (category === "All" || template.subject === category) && `${template.title} ${template.subject} ${template.description}`.toLowerCase().includes(query.toLowerCase())), [query, category, templates]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  useEffect(() => { setPage(1); }, [query, category]);

  const useTemplate = async () => {
    if (!selected) return;
    setStarting(true); setError("");
    try {
      const attempt = await api("attempts", { collection_id: selected.id, minutes: selected.duration_minutes || 30, shuffle: true });
      router.push(`/exam/${attempt.id}`);
    } catch (requestError) { setError(errorMessage(requestError)); setStarting(false); }
  };

  return <AppShell title="Templates" allowAnonymous>
    <div className="page-heading"><div><div className="eyebrow"><span />TEMPLATE GALLERY</div><h2>Start with a live structure.</h2><p>Explore published examination templates, then configure your first attempt.</p></div><Link className="button button-primary" href="/question-bank"><Plus size={15} /> Create your own</Link></div>
    <div className="preview-notice"><span className="preview-dot" /> Live templates come from the EXAMIFY catalog. No design-preview records are substituted for real inventory.</div>
    <div className="filter-bar template-filters"><div className="input search-input"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search templates" aria-label="Search templates" /></div><select className="input" value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter template subject">{categories.map((item) => <option key={item}>{item}</option>)}</select></div>
    {loading ? <DataSkeleton label="Loading live templates" /> : error ? <div className="panel"><div className="panel-body"><StatusMessage>{error}</StatusMessage><button className="button button-outline" type="button" onClick={load}>Try again</button></div></div> : filtered.length ? <div className="template-gallery">{visible.map((template) => <article className="exam-template" key={template.id}><div className="template-art"><span>LIVE TEMPLATE</span><div className="template-orbit" /><ShieldCheck size={42} strokeWidth={1.2} /></div><div className="template-body"><div className="template-category">{template.subject}<span>{template.status.toUpperCase()}</span></div><h3><MathText text={template.title} /></h3><p>{template.owner_name}</p><div className="template-meta"><span><BookOpen size={14} />{template.count} {template.count === 1 ? "question" : "questions"}</span><span><Clock3 size={14} />{template.duration_minutes ? `${template.duration_minutes} min` : "Untimed"}</span></div><button className="text-link" type="button" onClick={() => { setSelected(template); setError(""); }}>Preview format <ArrowRight size={14} /></button></div></article>)}</div> : <div className="empty-state"><Search size={27} /><h3>No matching live templates</h3><p>Try another search or check back when a teacher publishes a template.</p><button className="button button-outline" type="button" onClick={() => { setQuery(""); setCategory("All"); }}>Clear filters</button></div>}
    <Pagination page={currentPage} pages={pages} total={filtered.length} onPage={setPage} label="Template gallery pagination" />
    <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.title || "Template preview"}>
      {selected && <div className="template-modal-content"><div className="template-category">{selected.subject}<span>LIVE CATALOG</span></div><p><MathText text={selected.description || "A published EXAMIFY examination template."} /></p><div className="detail-list"><div><span>Question count</span><strong>{selected.count}</strong></div><div><span>Recommended duration</span><strong>{selected.duration_minutes ? `${selected.duration_minutes} minutes` : "Choose when you start"}</strong></div><div><span>Difficulty</span><strong>{selected.difficulty}</strong></div><div><span>Teacher</span><strong>{selected.owner_name}</strong></div></div><StatusMessage>{error}</StatusMessage><div className="modal-actions"><Link className="button button-ghost" href="/question-bank">Create a similar exam</Link><button className="button button-primary" type="button" onClick={useTemplate} disabled={starting}>{starting ? "Starting…" : "Use this template"}<ArrowRight size={15} /></button></div></div>}
    </Modal>
  </AppShell>;
}

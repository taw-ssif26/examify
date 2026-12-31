"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Clock3, Plus, Search, ShieldCheck } from "lucide-react";
import AppShell from "@/components/AppShell";
import { Modal } from "@/components/ui";
import { templatePreviews } from "@/lib/preview-data";

export default function Templates() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [selected, setSelected] = useState(null);
  const categories = ["All", ...new Set(templatePreviews.map((template) => template.category))];
  const filtered = useMemo(() => templatePreviews.filter((template) => (category === "All" || template.category === category) && `${template.title} ${template.subject}`.toLowerCase().includes(query.toLowerCase())), [query, category]);

  return (
    <AppShell title="Templates" allowAnonymous>
      <div className="page-heading"><div><div className="eyebrow"><span />TEMPLATE GALLERY</div><h2>Start with a proven structure.</h2><p>Explore examination formats, then create your own validated question collection.</p></div><Link className="button button-primary" href="/question-bank"><Plus size={15} /> Create your own</Link></div>
      <div className="preview-notice"><span className="preview-dot" /> Design previews only. These templates are not live platform inventory or participation records.</div>
      <div className="filter-bar template-filters"><div className="input search-input"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search templates" aria-label="Search templates" /></div><select className="input" value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter template category">{categories.map((item) => <option key={item}>{item}</option>)}</select></div>
      {filtered.length ? <div className="template-gallery">{filtered.map((template) => <article className={`exam-template exam-template-${template.accent}`} key={template.id}><div className="template-art"><span>FORMAT</span><div className="template-orbit" /><ShieldCheck size={42} strokeWidth={1.2} /></div><div className="template-body"><div className="template-category">{template.category}<span>PREVIEW</span></div><h3>{template.title}</h3><p>{template.subject}</p><div className="template-meta"><span><BookOpen size={14} />{template.questions} questions</span><span><Clock3 size={14} />{template.duration ? `${template.duration} min` : "Untimed"}</span></div><button className="text-link" type="button" onClick={() => setSelected(template)}>Preview format <ArrowRight size={14} /></button></div></article>)}</div> : <div className="empty-state"><Search size={27} /><h3>No matching template formats</h3><p>Try another search or category.</p><button className="button button-outline" type="button" onClick={() => { setQuery(""); setCategory("All"); }}>Clear filters</button></div>}
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.title || "Template preview"}>
        {selected && <div className="template-modal-content"><div className="template-category">{selected.category}<span>DESIGN PREVIEW</span></div><p>{selected.description}</p><div className="detail-list"><div><span>Question count</span><strong>{selected.questions}</strong></div><div><span>Recommended duration</span><strong>{selected.duration ? `${selected.duration} minutes` : "Untimed"}</strong></div><div><span>Difficulty</span><strong>{selected.difficulty}</strong></div><div><span>Subject</span><strong>{selected.subject}</strong></div></div><div className="modal-note">To use this format, create a question collection with the EKJAM JSON schema. No live template record is being changed.</div><Link className="button button-primary" href={`/question-bank?template=${selected.id}`}>Build a similar exam <ArrowRight size={15} /></Link></div>}
      </Modal>
    </AppShell>
  );
}

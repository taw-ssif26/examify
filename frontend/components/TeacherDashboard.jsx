"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, FolderOpen, Plus, ShieldCheck } from "lucide-react";
import AppShell, { WorkspaceError } from "@/components/AppShell";
import { DataSkeleton } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export default function TeacherDashboard() {
  const [overview, setOverview] = useState(null);
  const [collections, setCollections] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = async () => {
    setLoading(true); setError("");
    try { const [summary, content] = await Promise.all([api("teacher/overview"), api("teacher/collections")]); setOverview(summary); setCollections(content.collections || []); }
    catch (requestError) { setError(errorMessage(requestError)); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  return <AppShell title="Teacher studio">
    {loading ? <DataSkeleton variant="list" count={3} label="Opening your teacher studio" /> : error ? <WorkspaceError error={error} onRetry={load} /> : <>
      <div className="page-heading"><div><div className="eyebrow"><span />TEACHER STUDIO</div><h2>Publish with purpose.</h2><p>Manage your question collections, templates, and scheduled competitions.</p></div><Link className="button button-primary" href="/question-bank"><Plus size={15} /> Create content</Link></div>
      <div className="metric-grid"><div className="metric-card"><div className="metric-label">COLLECTIONS</div><div className="metric-value">{overview?.collections || 0}</div><div className="metric-note">Your question bank</div></div><div className="metric-card"><div className="metric-label">PUBLISHED</div><div className="metric-value">{overview?.published || 0}</div><div className="metric-note">Visible in the live catalog</div></div><div className="metric-card"><div className="metric-label">ATTEMPTS</div><div className="metric-value">{overview?.attempts || 0}</div><div className="metric-note">Across your examinations</div></div><div className="metric-card"><div className="metric-label">ACCESS</div><div className="metric-value"><ShieldCheck size={25} /></div><div className="metric-note">Verified teacher account</div></div></div>
      <section className="panel collection-panel"><div className="panel-head"><h3>Your content</h3><span>{collections.length} COLLECTIONS</span></div><div className="panel-body">{collections.length ? <div className="collection-list">{collections.map((collection) => <div className="collection-row" key={collection.id}><span className="activity-icon"><FolderOpen size={16} /></span><div><strong>{collection.title}</strong><p>{collection.subject} · {collection.count} {collection.count === 1 ? "question" : "questions"} · {collection.published ? "Published" : "Private"}</p></div><Link className="button button-outline button-small" href={`/exams?collection=${collection.id}`}>Open <ArrowRight size={13} /></Link></div>)}</div> : <div className="empty-state compact-empty"><BookOpen size={25} /><h3>Create your first examination</h3><p>Import questions, then choose private, public, template, or competition publishing.</p><Link className="button button-primary" href="/question-bank">Open Question Bank</Link></div>}</div></section>
    </>}
  </AppShell>;
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, ShieldCheck, X } from "lucide-react";
import AppShell from "@/components/AppShell";
import MathText from "@/components/MathText";
import { DataSkeleton, Pagination, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const statuses = [["pending", "Pending"], ["review", "Needs review"], ["public", "Approved"], ["rejected", "Rejected"], ["all", "All"]];

export default function ContributionReview() {
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(null);

  const load = async () => {
    setLoading(true); setError("");
    try {
      const data = await api(`admin/contributions?status=${status}&page=${page}&page_size=20`);
      setItems(data.contributions || []); setPagination(data.pagination || null);
    } catch (requestError) { setError(errorMessage(requestError)); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [status, page]);

  const review = async (id, action) => {
    setBusy(id); setError(""); setMessage("");
    try {
      const result = await api(`admin/contributions/${id}`, { action, review_note: action === "approve" ? "Approved by moderator" : "Rejected by moderator" }, "PATCH");
      setMessage(`Question ${result.status}.`);
      await load();
    } catch (requestError) { setError(errorMessage(requestError)); }
    finally { setBusy(null); }
  };

  return <AppShell title="Contribution review">
    <div className="page-heading"><div><div className="eyebrow"><span />ADMIN / COMMUNITY CONTENT</div><h2>Review before publishing.</h2><p>Approve valid student contributions or reject unsuitable submissions. Imported CSV rows flagged for review stay private.</p></div><ShieldCheck size={28} /></div>
    <div className="mode-tabs contribution-review-tabs" role="tablist" aria-label="Contribution status">{statuses.map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={status === value} className={status === value ? "active" : ""} onClick={() => { setStatus(value); setPage(1); }}>{label}</button>)}</div>
    <StatusMessage tone={message ? "success" : "error"}>{message || error}</StatusMessage>
    {loading ? <DataSkeleton variant="list" count={3} label="Loading contribution review queue" /> : items.length ? <div className="contribution-review-list">{items.map((item) => <article className="panel contribution-review-card" key={item.id}><div className="panel-head"><div><span className={`badge ${item.status === "public" ? "success" : "warning"}`}>{item.status}</span><h3>{item.exam} · {item.year || "Any year"}</h3></div><span>{item.contributor_email || "Community"}</span></div><div className="panel-body"><p className="review-meta">{item.subject} · {item.topic}{item.sub_topic ? ` · ${item.sub_topic}` : ""}</p><h3><MathText text={item.question} /></h3><div className="practice-options">{(item.options || []).map((option) => <span className={option.id === item.answer ? "correct-option" : ""} key={option.id}><b>{option.id}</b><MathText text={option.text} />{option.id === item.answer ? " · correct" : ""}</span>)}</div>{item.explanation && <p><strong>Explanation:</strong> <MathText text={item.explanation} /></p>}{item.review_note && <p className="field-hint">Review note: {item.review_note}</p>}<div className="modal-actions">{item.status === "pending" && <button className="button button-primary button-small" type="button" disabled={busy === item.id} onClick={() => review(item.id, "approve")}><Check size={14} /> Approve & publish</button>}{!["public", "rejected"].includes(item.status) && <button className="button button-outline button-small" type="button" disabled={busy === item.id} onClick={() => review(item.id, "reject")}><X size={14} /> Reject</button>}</div></div></article>)}</div> : <div className="empty-state compact-empty"><ShieldCheck size={26} /><h3>No contributions in this view</h3><p>Choose another status or check back after students submit questions.</p><Link className="button button-outline" href="/admin">Back to admin</Link></div>}
    <Pagination page={page} pages={pagination?.pages || 1} total={pagination?.total} onPage={setPage} label="Contribution review pagination" />
  </AppShell>;
}

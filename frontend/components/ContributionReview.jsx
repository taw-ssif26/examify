"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, FileJson, ShieldCheck, X } from "lucide-react";
import AppShell from "@/components/AppShell";
import MathText from "@/components/MathText";
import { DataSkeleton, Modal, Pagination, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

const statuses = [["pending", "Pending"], ["review", "Needs review"], ["public", "Approved"], ["rejected", "Rejected"], ["all", "All"]];

function ContributionCard({ item, busy, onReview }) {
  return <article className="panel contribution-review-card">
    <div className="panel-head"><div><span className={`badge ${item.status === "public" ? "success" : "warning"}`}>{item.status}</span><h3>{item.exam} · {item.year || "Any year"}</h3></div><span>{item.contributor_email || "Community"}</span></div>
    <div className="panel-body"><p className="review-meta">{item.subject} · {item.topic}{item.sub_topic ? ` · ${item.sub_topic}` : ""}</p><h3><MathText text={item.question} /></h3><div className="practice-options">{(item.options || []).map((option) => <span className={option.id === item.answer ? "correct-option" : ""} key={option.id}><b>{option.id}</b><MathText text={option.text} />{option.id === item.answer ? " · correct" : ""}</span>)}</div>{item.explanation && <p><strong>Explanation:</strong> <MathText text={item.explanation} /></p>}{item.review_note && <p className="field-hint">Review note: {item.review_note}</p>}<div className="modal-actions">{item.status === "pending" && <button className="button button-primary button-small" type="button" disabled={busy} onClick={() => onReview(item.id, "approve")}><Check size={14} /> Approve & publish</button>}{!["public", "rejected"].includes(item.status) && <button className="button button-outline button-small" type="button" disabled={busy} onClick={() => onReview(item.id, "reject")}><X size={14} /> Reject</button>}</div></div>
  </article>;
}

export default function ContributionReview() {
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [batches, setBatches] = useState([]);
  const [batchPagination, setBatchPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(null);
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [batchLoading, setBatchLoading] = useState(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchError, setBatchError] = useState("");

  const load = async () => {
    setLoading(true); setError("");
    try {
      const [singleData, batchData] = await Promise.all([
        api(`admin/contributions?status=${status}&page=${page}&page_size=20`),
        api(`admin/contribution-batches?status=${status}&page=${page}&page_size=20`),
      ]);
      setItems(singleData.contributions || []);
      setPagination(singleData.pagination || null);
      setBatches(batchData.batches || []);
      setBatchPagination(batchData.pagination || null);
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

  const openBatch = async (id) => {
    setBatchLoading(id); setBatchError("");
    try { setSelectedBatch(await api(`admin/contribution-batches/${id}`)); }
    catch (requestError) { setBatchError(errorMessage(requestError)); }
    finally { setBatchLoading(null); }
  };

  const reviewBatch = async (action) => {
    if (!selectedBatch) return;
    setBatchBusy(true); setBatchError(""); setMessage("");
    try {
      const result = await api(`admin/contribution-batches/${selectedBatch.id}`, {
        action,
        review_note: action === "approve" ? "Entire batch approved by moderator" : "Entire batch rejected by moderator",
      }, "PATCH");
      setMessage(`Batch ${result.status}.`);
      setSelectedBatch(null);
      await load();
    } catch (requestError) { setBatchError(errorMessage(requestError)); }
    finally { setBatchBusy(false); }
  };

  const changeStatus = (value) => { setStatus(value); setPage(1); };
  const hasContent = items.length > 0 || batches.length > 0;

  return <AppShell title="Contribution review">
    <div className="page-heading"><div><div className="eyebrow"><span />ADMIN / COMMUNITY CONTENT</div><h2>Review before publishing.</h2><p>Approve valid student contributions or reject unsuitable submissions. JSON files are reviewed and published as one complete batch.</p></div><ShieldCheck size={28} /></div>
    <div className="mode-tabs contribution-review-tabs" role="tablist" aria-label="Contribution status">{statuses.map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={status === value} className={status === value ? "active" : ""} onClick={() => changeStatus(value)}>{label}</button>)}</div>
    <StatusMessage tone={message ? "success" : "error"}>{message || error}</StatusMessage>
    {loading ? <DataSkeleton variant="list" count={3} label="Loading contribution review queue" /> : hasContent ? <div className="contribution-review-list">
      {batches.map((batch) => <article className="panel contribution-review-card batch-review-card" key={batch.id}>
        <div className="panel-head"><div><span className={`badge ${batch.status === "public" ? "success" : "warning"}`}>{batch.status}</span><h3><FileJson size={15} /> JSON bank · {batch.question_count.toLocaleString()} questions</h3></div><span>{batch.contributor_email}</span></div>
        <div className="panel-body"><p className="review-meta">Batch {batch.id.slice(0, 8)} · one moderated upload</p>{batch.preview?.[0] && <h3><MathText text={batch.preview[0].question} /></h3>}<p className="field-hint">Open the complete file to inspect every question before approving or rejecting it together.</p><div className="modal-actions"><button className="button button-primary button-small" type="button" disabled={batchLoading === batch.id} onClick={() => openBatch(batch.id)}>{batchLoading === batch.id ? "Opening batch…" : "Review entire batch"}<ArrowRightIcon /></button></div></div>
      </article>)}
      {items.map((item) => <ContributionCard key={item.id} item={item} busy={busy === item.id} onReview={review} />)}
    </div> : <div className="empty-state compact-empty"><ShieldCheck size={26} /><h3>No contributions in this view</h3><p>Choose another status or check back after students submit questions.</p><Link className="button button-outline" href="/admin">Back to admin</Link></div>}
    {pagination?.pages > 1 && <Pagination page={page} pages={pagination.pages} total={pagination.total} onPage={setPage} label="Single contribution pagination" />}
    {batchPagination?.pages > 1 && <Pagination page={page} pages={batchPagination.pages} total={batchPagination.total} onPage={setPage} label="Contribution batch pagination" />}
    <Modal open={!!selectedBatch} onClose={() => { if (!batchBusy) setSelectedBatch(null); }} title={`JSON batch ${selectedBatch?.id?.slice(0, 8) || ""}`} className="batch-review-modal">
      {selectedBatch && <div className="batch-review-detail">
        <div className="batch-review-summary"><span className={`badge ${selectedBatch.status === "public" ? "success" : "warning"}`}>{selectedBatch.status}</span><strong>{selectedBatch.question_count.toLocaleString()} questions</strong><span>{selectedBatch.contributor_email}</span></div>
        <p className="field-hint">Review the complete uploaded file. Approval publishes every question in this batch; rejection keeps the whole batch private.</p>
        <div className="batch-question-list">{(selectedBatch.questions || []).map((item, index) => <article className="batch-question-card" key={item.id}><div className="practice-question-meta"><span>QUESTION {index + 1}</span><span>{item.exam} · {item.year}</span></div><h3><MathText text={item.question} /></h3><div className="practice-options">{(item.options || []).map((option) => <span className={option.id === item.answer ? "correct-option" : ""} key={option.id}><b>{option.id}</b><MathText text={option.text} />{option.id === item.answer ? " · correct" : ""}</span>)}</div><p><strong>Answer:</strong> {item.answer}</p>{item.explanation && <p><strong>Explanation:</strong> <MathText text={item.explanation} /></p>}</article>)}</div>
        <StatusMessage>{batchError}</StatusMessage>
        <div className="modal-actions"><button className="button button-outline" type="button" disabled={batchBusy} onClick={() => reviewBatch("reject")}><X size={14} /> Reject entire batch</button><button className="button button-primary" type="button" disabled={batchBusy} onClick={() => reviewBatch("approve")}><Check size={14} /> {batchBusy ? "Saving…" : "Approve entire batch"}</button></div>
      </div>}
    </Modal>
  </AppShell>;
}

function ArrowRightIcon() {
  return <span aria-hidden="true">→</span>;
}

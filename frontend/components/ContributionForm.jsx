"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Plus, ShieldCheck } from "lucide-react";
import AppShell from "@/components/AppShell";
import MathText from "@/components/MathText";
import { DataSkeleton, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import BulkContributionUpload from "@/components/BulkContributionUpload";

const blankQuestion = { question: "", options: ["", "", "", ""], answer: "A", explanation: "", reference: "" };
const initialForm = { exam: "", year: "2027", subject: "", topic: "", sub_topic: "", ...blankQuestion };

export default function ContributionForm() {
  const [form, setForm] = useState(initialForm);
  const [submissions, setSubmissions] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadSubmissions = async () => {
    setLoading(true);
    try {
      const data = await api("contributions/mine");
      setSubmissions(data.contributions || []);
      setBatches(data.batches || []);
    }
    catch (requestError) { setError(errorMessage(requestError)); }
    finally { setLoading(false); }
  };
  useEffect(() => { loadSubmissions(); }, []);

  const update = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));
  const updateOption = (index, value) => setForm((previous) => ({ ...previous, options: previous.options.map((option, optionIndex) => optionIndex === index ? value : option) }));
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true); setError(""); setMessage("");
    try {
      const result = await api("contributions", {
        exam: form.exam.trim(), year: Number(form.year), subject: form.subject.trim(), topic: form.topic.trim(), sub_topic: form.sub_topic.trim(),
        question: {
          type: "mcq", question: form.question.trim(),
          options: form.options.map((text, index) => ({ id: String.fromCharCode(65 + index), text: text.trim() })),
          answer: form.answer, accepted: [], tolerance: 0,
          explanation: form.explanation.trim(), reference: form.reference.trim() || null,
          topic: form.topic.trim(), marks: 1, negative_marks: 0,
        },
      });
      setMessage(result.message || "Question submitted for moderator review.");
      setForm((previous) => ({ ...previous, ...blankQuestion }));
      await loadSubmissions();
    } catch (requestError) { setError(errorMessage(requestError)); }
    finally { setSaving(false); }
  };

  const singleSubmissions = submissions.filter((item) => !item.batch_id);

  return <AppShell title="Contribute a question">
    <div className="page-heading"><div><div className="eyebrow"><span />COMMUNITY QUESTION BANK</div><h2>Add what you know.</h2><p>Share a public practice question from MAT 26, JnU admission Biology, medical examinations, or any other exam.</p></div><Link className="button button-outline" href="/practice"><BookOpen size={15} /> Browse public banks</Link></div>
    <div className="integration-banner"><ShieldCheck size={18} /><div><strong>Moderated before publication</strong><p>Your submission stays private while a moderator reviews it. Approved questions appear in the public practice bank with your exam name.</p></div></div>
    <div className="bulk-contribution-section" id="bulk-contribution"><BulkContributionUpload onSubmitted={loadSubmissions} /></div>
    <div className="contribution-layout"><section className="panel"><div className="panel-head"><h3>Submit an MCQ</h3><Plus size={17} /></div><div className="panel-body"><form className="form-grid" onSubmit={submit}>
      <div className="field"><label htmlFor="contribution-exam">Exam name</label><input id="contribution-exam" value={form.exam} onChange={(event) => update("exam", event.target.value)} placeholder="e.g. MAT 26 or JnU admission" required /></div>
      <div className="field"><label htmlFor="contribution-year">Exam year</label><input id="contribution-year" type="number" min="1900" max="2100" value={form.year} onChange={(event) => update("year", event.target.value)} required /></div>
      <div className="field"><label htmlFor="contribution-subject">Subject</label><input id="contribution-subject" value={form.subject} onChange={(event) => update("subject", event.target.value)} placeholder="e.g. Biology" required /></div>
      <div className="field"><label htmlFor="contribution-topic">Topic</label><input id="contribution-topic" value={form.topic} onChange={(event) => update("topic", event.target.value)} placeholder="e.g. Cell and molecular biology" required /></div>
      <div className="field full"><label htmlFor="contribution-subtopic">Sub topic (optional)</label><input id="contribution-subtopic" value={form.sub_topic} onChange={(event) => update("sub_topic", event.target.value)} placeholder="e.g. Cell structure" /></div>
      <div className="field full"><label htmlFor="contribution-question">Question</label><textarea id="contribution-question" value={form.question} onChange={(event) => update("question", event.target.value)} placeholder="Write the question clearly" required /></div>
      <div className="field full contribution-options"><span className="field-label">Answer options</span>{form.options.map((option, index) => <div className="option-editor" key={index}><span>{String.fromCharCode(65 + index)}</span><input value={option} onChange={(event) => updateOption(index, event.target.value)} placeholder={`Option ${String.fromCharCode(65 + index)}`} aria-label={`Option ${String.fromCharCode(65 + index)}`} required /><label><input type="radio" name="contribution-correct" checked={form.answer === String.fromCharCode(65 + index)} onChange={() => update("answer", String.fromCharCode(65 + index))} /> Correct</label></div>)}</div>
      <div className="field"><label htmlFor="contribution-explanation">Explanation (optional)</label><textarea id="contribution-explanation" value={form.explanation} onChange={(event) => update("explanation", event.target.value)} placeholder="Explain the correct answer for reviewers and students" /></div>
      <div className="field"><label htmlFor="contribution-reference">Reference (optional)</label><input id="contribution-reference" value={form.reference} onChange={(event) => update("reference", event.target.value)} placeholder="Source or textbook reference" /></div>
      <div className="full"><StatusMessage tone={message ? "success" : "error"}>{message || error}</StatusMessage><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Submitting…" : "Submit for review"}<ArrowRight size={15} /></button></div>
    </form></div></section>
    <aside className="panel contribution-status"><div className="panel-head"><h3>Your submissions</h3><span>{singleSubmissions.length + batches.reduce((sum, batch) => sum + batch.question_count, 0)} QUESTIONS</span></div><div className="panel-body">{loading ? <DataSkeleton variant="list" count={2} label="Loading your contributions" /> : singleSubmissions.length || batches.length ? <><div className="contribution-batch-list">{batches.map((batch) => <article className="contribution-batch-item" key={batch.id}><div><span className={`badge ${batch.status === "public" ? "success" : "warning"}`}>{batch.status}</span><small>ONE FILE · ONE BATCH</small></div><h3><MathText text={batch.preview?.[0]?.question || `${batch.question_count} questions in this JSON upload`} /></h3><p>{batch.question_count} questions awaiting or completing one moderated review.</p>{batch.review_note && <small>{batch.review_note}</small>}</article>)}</div><div className="contribution-list">{singleSubmissions.map((item) => <article key={item.id}><div><span className={`badge ${item.status === "public" ? "success" : item.status === "rejected" ? "danger" : "warning"}`}>{item.status}</span><span>{item.exam} · {item.year}</span></div><h3><MathText text={item.question} /></h3><p>{item.subject} · {item.topic}</p>{item.review_note && <small>{item.review_note}</small>}</article>)}</div></> : <div className="empty-state compact-empty"><BookOpen size={24} /><h3>No contributions yet</h3><p>Your submitted questions and review status will appear here.</p></div>}</div></aside></div>
  </AppShell>;
}

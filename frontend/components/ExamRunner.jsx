"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Download, Flag, Share2, ShieldCheck, Timer, XCircle } from "lucide-react";
import Brand from "@/components/Brand";
import { LoadingBlock, Modal, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

function formatTime(seconds) {
  if (seconds == null) return "Untimed";
  const safe = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function correctAnswer(question) {
  if (question.type === "mcq") return question.options?.find((option) => option.id === question.answer)?.text || question.answer;
  return question.answer;
}

function ResultView({ attempt, onDownload, onShare, error }) {
  const result = attempt.result;
  const rows = result.rows || [];
  const correct = rows.filter((row) => row.status === "correct").length;
  const incorrect = rows.filter((row) => row.status === "incorrect").length;
  const unanswered = rows.filter((row) => row.status === "unanswered").length;
  const accuracy = rows.length ? Math.round((correct / rows.length) * 100) : 0;
  const download = () => onDownload();
  const share = () => onShare();
  return (
    <div className="results-view">
      <div className="page-heading"><div><div className="eyebrow"><span />EXAMINATION COMPLETE</div><h2>Your result is in.</h2><p>{attempt.title} · Review every decision and keep moving forward.</p></div><div className="result-actions"><button className="button button-outline" type="button" onClick={download}><Download size={15} /> Download summary</button><button className="button button-ghost" type="button" onClick={share}><Share2 size={15} /> Share</button></div></div>
      {error && <StatusMessage>{error}</StatusMessage>}
      <section className="result-hero"><div className="eyebrow"><span />FINAL SCORE</div><div className="result-score">{result.score}<small> / {result.max}</small></div><p className="result-percentage">{result.max ? Math.round((result.score / result.max) * 100) : 0}% overall · {accuracy}% accuracy</p></section>
      <div className="result-grid"><div className="metric-card"><div className="metric-label">CORRECT</div><div className="metric-value">{correct}</div><div className="metric-note">Questions answered correctly</div></div><div className="metric-card"><div className="metric-label">INCORRECT</div><div className="metric-value">{incorrect}</div><div className="metric-note">Review these carefully</div></div><div className="metric-card"><div className="metric-label">UNANSWERED</div><div className="metric-value">{unanswered}</div><div className="metric-note">No answer submitted</div></div><div className="metric-card"><div className="metric-label">ACCURACY</div><div className="metric-value">{accuracy}%</div><div className="metric-note">Correct of all questions</div></div></div>
      <section className="panel"><div className="panel-head"><h3>Question-wise review</h3><span>{rows.length} QUESTIONS</span></div><div className="panel-body">{attempt.questions.map((question, index) => {
        const row = rows[index] || {};
        const given = attempt.answers?.[index];
        return <article className="review-item" key={index}><div className={`review-status ${row.status}`} >{row.status === "correct" ? <CheckCircle2 size={14} /> : row.status === "incorrect" ? <XCircle size={14} /> : <Flag size={14} />}{row.status || "unanswered"} · {row.marks ?? 0} marks</div><h3>{index + 1}. {question.question}</h3><p>Your answer: <strong>{given || "Not answered"}</strong></p><p className="correct-answer">Correct answer: {correctAnswer(question)}</p>{question.explanation && <p>{question.explanation}</p>}</article>;
      })}</div></section>
      <div className="result-footer"><Link className="button button-primary" href="/dashboard">Return to dashboard <ArrowRight size={15} /></Link><span>Rank and time-spent analytics require the performance API.</span></div>
    </div>
  );
}

export default function ExamRunner({ id }) {
  const router = useRouter();
  const [attempt, setAttempt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState(0);
  const [left, setLeft] = useState(null);
  const [saveMessage, setSaveMessage] = useState("");
  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [flagged, setFlagged] = useState(new Set());
  const queue = useRef(Promise.resolve());
  const failed = useRef({});
  const autoSubmitted = useRef(false);
  const submitRef = useRef(null);
  const submittingRef = useRef(false);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api(`attempts/${id}`);
      setAttempt(data);
      setLeft(data.remaining);
      setCurrent(Math.max(0, data.questions.findIndex((_, index) => !data.answers?.[index])));
      if (data.questions.every((_, index) => data.answers?.[index])) setCurrent(0);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const send = (index, value) => {
    const attemptId = attempt.id;
    queue.current = queue.current
      .then(() => api(`attempts/${attemptId}/answer`, { index, value }, "PUT"))
      .then(() => { delete failed.current[index]; setSaveMessage(""); })
      .catch(() => { failed.current[index] = value; setSaveMessage("An answer could not be saved. Reconnect and retry before submitting."); });
  };

  const choose = (index, value) => {
    setAttempt((previous) => ({ ...previous, answers: { ...previous.answers, [index]: value } }));
    send(index, value);
  };

  const submit = async (automatic = false) => {
    if (!attempt || attempt.result || submittingRef.current) return;
    const attemptId = attempt.id;
    submittingRef.current = true;
    setSubmitOpen(false);
    setSubmitting(true);
    setError("");
    try {
      // The queue always settles, including failed requests. Retry any failed
      // answers once before submitting so automatic expiry cannot silently
      // discard the latest response.
      await queue.current;
      for (const [index, value] of Object.entries(failed.current)) {
        try {
          await api(`attempts/${attemptId}/answer`, { index: Number(index), value }, "PUT");
          if (failed.current[index] === value) delete failed.current[index];
        } catch {
          failed.current[index] = value;
        }
      }
      if (Object.keys(failed.current).length) {
        throw new Error("Some answers are not saved. Reconnect and retry before submitting.");
      }
      const result = await api(`attempts/${attemptId}/submit`, {});
      failed.current = {};
      setAttempt(result);
      setLeft(null);
      setSaveMessage("");
    } catch (requestError) {
      const message = errorMessage(requestError);
      autoSubmitted.current = false;
      // At expiry the server may already have finalized the attempt while a
      // retry was in flight. Reconcile so the student sees the saved result and
      // the original warning rather than a stale runner.
      if (automatic) {
        try {
          const latest = await api(`attempts/${attemptId}`);
          setAttempt(latest);
          setLeft(latest.remaining);
        } catch {
          // Preserve the submission error if reconciliation is also offline.
        }
      }
      setError(message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };
  submitRef.current = submit;

  useEffect(() => {
    if (!attempt || attempt.result || attempt.remaining == null) return undefined;
    const end = Date.now() + attempt.remaining * 1000;
    let finished = false;
    const tick = () => {
      const remaining = Math.max(0, (end - Date.now()) / 1000);
      setLeft(remaining);
      if (remaining <= 0 && !finished) {
        finished = true;
        if (!autoSubmitted.current) {
          autoSubmitted.current = true;
          submitRef.current?.(true);
        }
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [attempt?.id, !!attempt?.result]);

  useEffect(() => {
    const onKey = (event) => {
      if (!attempt || attempt.result || event.target.matches("input, textarea, select")) return;
      if (event.key === "ArrowRight") setCurrent((value) => Math.min(attempt.questions.length - 1, value + 1));
      if (event.key === "ArrowLeft") setCurrent((value) => Math.max(0, value - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [attempt]);

  const downloadSummary = () => {
    if (!attempt?.result) return;
    const lines = [`EKJAM — ${attempt.title}`, `Score: ${attempt.result.score} / ${attempt.result.max}`, "", ...attempt.questions.map((question, index) => `Q${index + 1}: ${question.question}\nStatus: ${attempt.result.rows[index]?.status}\nYour answer: ${attempt.answers?.[index] || "Not answered"}\nCorrect answer: ${correctAnswer(question)}`)];
    const url = URL.createObjectURL(new Blob([lines.join("\n\n")], { type: "text/plain" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${attempt.title.replace(/[^a-z0-9]/gi, "-").toLowerCase()}-result.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const shareSummary = async () => {
    if (!attempt?.result) return;
    const text = `EKJAM — ${attempt.title}: ${attempt.result.score} / ${attempt.result.max}`;
    try {
      if (navigator.share) await navigator.share({ title: "My EKJAM result", text });
      else await navigator.clipboard.writeText(text);
      setSaveMessage("Result summary copied to your clipboard.");
    } catch { setSaveMessage("Sharing is unavailable in this browser."); }
  };

  if (loading) return <main className="exam-runner"><LoadingBlock label="Preparing your examination" /></main>;
  if (error && !attempt) return <main className="exam-runner"><div className="empty-state runner-error"><ShieldCheck size={28} /><h2>We couldn’t open this examination</h2><p>{error}</p><div className="modal-actions"><Link className="button button-ghost" href="/dashboard">Dashboard</Link><button className="button button-primary" type="button" onClick={load}>Try again</button></div></div></main>;
  if (!attempt) return null;

  const question = attempt.questions[current];
  const answered = attempt.questions.filter((_, index) => attempt.answers?.[index]).length;
  const progress = attempt.questions.length ? (answered / attempt.questions.length) * 100 : 0;

  return (
    <main className="exam-runner">
      <header className="exam-runner-header"><div className="exam-runner-title"><Link href="/dashboard" aria-label="EKJAM dashboard"><Brand compact /></Link><div><h1>{attempt.title}</h1><p>{attempt.result ? "COMPLETED ATTEMPT" : `${answered} OF ${attempt.questions.length} ANSWERED`}</p></div></div>{!attempt.result && <div className="exam-header-actions"><span className={`timer-box ${left != null && left < 60 ? "timer-low" : ""}`} role="timer" aria-live="off" aria-label={`Time remaining ${formatTime(left)}`}><Timer size={16} />{formatTime(left)}</span><button className="button button-ghost button-small" type="button" onClick={() => setSubmitOpen(true)}>Submit</button></div>}</header>
      {attempt.result ? <div className="exam-runner-layout result-layout"><ResultView attempt={attempt} onDownload={downloadSummary} onShare={shareSummary} error={error} /></div> : <div className="exam-runner-layout">
        <section className="question-area">
          <div className="question-progress"><span>QUESTION {current + 1} / {attempt.questions.length}</span><span>{Math.round(progress)}% COMPLETE</span></div><div className="progress-track"><span style={{ width: `${progress}%` }} /></div>
          <div className="question-count">QUESTION {String(current + 1).padStart(2, "0")}</div><h2>{question.question}</h2>
          {question.type === "mcq" ? <div className="answer-options" role="radiogroup" aria-label="Answer options">{question.options.map((option) => <label className={`answer-option ${attempt.answers?.[current] === option.id ? "selected" : ""}`} key={option.id}><input type="radio" name={`question-${current}`} value={option.id} checked={attempt.answers?.[current] === option.id} disabled={submitting} onChange={() => choose(current, option.id)} /><span className="option-letter">{option.id}</span><span>{option.text}</span></label>)}</div> : <div className="field"><label htmlFor="answer-input">{question.type === "numeric" ? "Numeric answer" : "Your answer"}</label><input className="question-input" id="answer-input" inputMode={question.type === "numeric" ? "decimal" : "text"} maxLength={500} value={attempt.answers?.[current] || ""} disabled={submitting} onChange={(event) => choose(current, event.target.value)} placeholder={question.type === "numeric" ? "Enter a number" : "Type your answer"} /></div>}
          <div className="question-tools"><button className={`flag-button ${flagged.has(current) ? "flagged" : ""}`} type="button" aria-pressed={flagged.has(current)} onClick={() => setFlagged((previous) => { const next = new Set(previous); if (next.has(current)) next.delete(current); else next.add(current); return next; })}><Flag size={14} />{flagged.has(current) ? "Flagged for review" : "Flag for review"}</button><span className="save-state">{saveMessage || "Answers save automatically"}</span></div>
          <StatusMessage>{saveMessage && saveMessage.includes("could not") ? saveMessage : ""}</StatusMessage><StatusMessage>{error}</StatusMessage>
          <div className="question-navigation"><button className="button button-ghost" type="button" disabled={current === 0} onClick={() => setCurrent(current - 1)}><ArrowLeft size={15} /> Previous</button><button className="button button-outline" type="button" onClick={() => setSubmitOpen(true)}>Review & submit</button><button className="button button-primary" type="button" disabled={current === attempt.questions.length - 1} onClick={() => setCurrent(current + 1)}>Next <ArrowRight size={15} /></button></div>
        </section>
        <aside className="question-palette"><h3>QUESTION PALETTE</h3><div className="palette-grid">{attempt.questions.map((_, index) => <button type="button" key={index} className={`${attempt.answers?.[index] ? "answered" : ""} ${current === index ? "current" : ""}`} onClick={() => setCurrent(index)} aria-current={current === index ? "step" : undefined} aria-label={`Question ${index + 1}${attempt.answers?.[index] ? ", answered" : ""}`}>{index + 1}</button>)}</div><div className="palette-legend"><span><i className="answered" /> Answered</span><span><i /> Unanswered</span></div><button className="button button-primary submit-button" type="button" onClick={() => setSubmitOpen(true)}>Submit examination</button><p className="field-hint palette-note">You can review and change answers before submission.</p></aside>
      </div>}
      <Modal open={submitOpen} onClose={() => setSubmitOpen(false)} title="Submit this examination?" className="submit-modal"><p>You have answered <strong>{answered} of {attempt.questions.length}</strong> questions. {attempt.questions.length - answered > 0 ? `${attempt.questions.length - answered} will be marked unanswered.` : "All questions have an answer."}</p><div className="modal-note">Once submitted, answers are locked and your result is calculated by the server.</div><StatusMessage>{error}</StatusMessage><div className="modal-actions"><button className="button button-ghost" type="button" onClick={() => setSubmitOpen(false)}>Keep working</button><button className="button button-primary" type="button" onClick={() => submit()} disabled={submitting}>{submitting ? "Submitting…" : "Confirm submission"}<Check size={15} /></button></div></Modal>
    </main>
  );
}

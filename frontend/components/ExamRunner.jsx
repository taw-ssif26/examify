"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Download, Flag, Share2, ShieldCheck, Timer, XCircle } from "lucide-react";
import Brand from "@/components/Brand";
import MathText from "@/components/MathText";
import { DataSkeleton, Modal, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

function formatTime(seconds) {
  if (seconds == null) return "Untimed";
  const safe = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function correctAnswer(question) {
  if (question.type === "mcq") return question.options?.find((option) => option.id === question.answer)?.text || question.answer || "";
  return question.answer || "";
}

function formatDuration(seconds) {
  if (seconds == null) return "—";
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.round(seconds % 60);
  return minutes ? `${minutes}m ${remaining}s` : `${remaining}s`;
}

function answerText(question, value) {
  if (question.type === "mcq") return question.options?.find((option) => option.id === value)?.text || value || "Not answered";
  return value || "Not answered";
}

function ResultView({ attempt, onDownload, onShare, error }) {
  const result = attempt.result;
  const rows = result.rows || [];
  const correct = rows.filter((row) => row.status === "correct").length;
  const incorrect = rows.filter((row) => row.status === "incorrect").length;
  const unanswered = rows.filter((row) => row.status === "unanswered").length;
  const answered = correct + incorrect;
  const accuracy = answered ? Math.round((correct / answered) * 100) : 0;
  const subjects = {};
  attempt.questions.forEach((question, index) => {
    const row = rows[index] || {};
    const name = question.subject || question.topic || row.topic || "General";
    const bucket = subjects[name] || { name, total: 0, correct: 0, answered: 0, earned: 0, possible: 0 };
    bucket.total += 1;
    bucket.possible += Number(question.marks || 0);
    bucket.earned += Number(row.marks || 0);
    if (row.status === "correct") { bucket.correct += 1; bucket.answered += 1; }
    if (row.status === "incorrect") bucket.answered += 1;
    subjects[name] = bucket;
  });
  return <div className="results-view">
    <div className="page-heading"><div><div className="eyebrow"><span />EXAMINATION COMPLETE</div><h2>Your result is in.</h2><p>{attempt.title} · Review every decision and keep moving forward.</p></div><div className="result-actions"><button className="button button-outline" type="button" onClick={onDownload}><Download size={15} /> Download summary</button><button className="button button-ghost" type="button" onClick={onShare}><Share2 size={15} /> Share</button></div></div>
    {error && <StatusMessage>{error}</StatusMessage>}
    <section className="result-hero"><div className="eyebrow"><span />FINAL SCORE</div><div className="result-score">{result.score}<small> / {result.max}</small></div><p className="result-percentage">{result.max ? Math.round((result.score / result.max) * 100) : 0}% overall · {accuracy}% answered accuracy</p></section>
    <div className="result-grid"><div className="metric-card"><div className="metric-label">CORRECT</div><div className="metric-value">{correct}</div><div className="metric-note">Questions answered correctly</div></div><div className="metric-card"><div className="metric-label">INCORRECT</div><div className="metric-value">{incorrect}</div><div className="metric-note">Review these carefully</div></div><div className="metric-card"><div className="metric-label">UNANSWERED</div><div className="metric-value">{unanswered}</div><div className="metric-note">No answer submitted</div></div><div className="metric-card"><div className="metric-label">ACCURACY</div><div className="metric-value">{accuracy}%</div><div className="metric-note">Correct of answered questions</div></div><div className="metric-card"><div className="metric-label">TIME</div><div className="metric-value">{formatDuration(attempt.duration_seconds)}</div><div className="metric-note">Server-recorded duration</div></div></div>
    <section className="panel subject-performance"><div className="panel-head"><h3>Subject performance</h3><span>REAL RESULT DATA</span></div><div className="panel-body">{Object.keys(subjects).length ? <><div className="subject-performance-row" aria-hidden="true"><span>Subject / topic</span><span>Correct</span><span>Answered</span><span>Marks</span></div>{Object.values(subjects).map((subject) => <div className="subject-performance-row" key={subject.name}><strong>{subject.name}</strong><span>{subject.correct}/{subject.total}</span><span>{subject.answered}/{subject.total}</span><span>{subject.earned}/{subject.possible}</span></div>)}</> : <p className="field-hint">No subject breakdown is available for this attempt.</p>}</div></section>
    <section className="panel"><div className="panel-head"><h3>Question-wise review</h3><span>{rows.length} {rows.length === 1 ? "QUESTION" : "QUESTIONS"}</span></div><div className="panel-body">{attempt.questions.map((question, index) => {
      const row = rows[index] || {};
      const given = attempt.answers?.[index];
      return <article className="review-item" key={index}><div className={`review-status ${row.status}`}>{row.status === "correct" ? <CheckCircle2 size={14} /> : row.status === "incorrect" ? <XCircle size={14} /> : <Flag size={14} />}{row.status || "unanswered"} · {row.marks ?? 0} {Number(row.marks) === 1 ? "mark" : "marks"}</div><h3>{index + 1}. <MathText text={question.question} /></h3>{question.reference && <p className="question-reference">Reference: <strong><MathText text={question.reference} /></strong></p>}<p>Your answer: <strong><MathText text={answerText(question, given)} /></strong></p><p className="correct-answer">Correct answer: <MathText text={correctAnswer(question)} /></p>{question.explanation && <p><MathText text={question.explanation} /></p>}</article>;
    })}</div></section>
    <div className="result-footer"><Link className="button button-primary" href="/dashboard">Return to dashboard <ArrowRight size={15} /></Link><Link className="text-link" href="/performance">Open performance analytics <ArrowRight size={13} /></Link></div>
  </div>;
}

function FeedbackPanel({ feedback }) {
  if (!feedback) return null;
  return <div className={`instant-feedback ${feedback.status}`} role="status"><strong>{feedback.status === "correct" ? "Correct" : feedback.status === "incorrect" ? "Incorrect" : "Unanswered"} · {feedback.marks} {Number(feedback.marks) === 1 ? "mark" : "marks"}</strong><p>Correct answer: <strong><MathText text={feedback.correct_answer || "Not provided"} /></strong></p>{feedback.explanation && <p><MathText text={feedback.explanation} /></p>}{feedback.reference && <p>Reference: <MathText text={feedback.reference} /></p>}</div>;
}

function QuestionCard({ question, index, attempt, disabled, onChoose, onSubmit, showCheck = false, remaining, submitLabel = "Check & submit question" }) {
  const config = attempt.exam_config || {};
  const answerMode = question.answer_mode || config.answer_mode || "editable";
  const locked = (attempt.locked || []).includes(index) || (attempt.submitted || []).includes(index);
  const submitted = (attempt.submitted || []).includes(index);
  const feedback = attempt.feedbacks?.[index];
  const inputDisabled = disabled || locked;
  return <article className="question-card" id={`question-${index + 1}`}>
    <div className="question-card-top"><span className="question-count">QUESTION {String(index + 1).padStart(2, "0")}</span>{remaining != null && <span className="timer-box question-timer" role="timer" aria-label={`Time remaining for question ${index + 1}`}><Timer size={15} />{formatTime(remaining)}</span>}</div>
    {question.reference && <p className="question-reference">Reference: <strong><MathText text={question.reference} /></strong></p>}
    <h2><MathText text={question.question} /></h2>
    {question.type === "mcq" ? <div className="answer-options" role="radiogroup" aria-label={`Answer options for question ${index + 1}`}>{(question.options || []).map((option) => <label className={`answer-option ${attempt.answers?.[index] === option.id ? "selected" : ""} ${locked ? "locked" : ""}`} key={option.id}><input type="radio" name={`question-${index}`} value={option.id} checked={attempt.answers?.[index] === option.id} disabled={inputDisabled} onChange={() => onChoose(index, option.id)} /><span className="option-letter">{option.id}</span><span><MathText text={option.text} /></span></label>)}</div> : <div className="field"><label htmlFor={`answer-input-${index}`}>{question.type === "numeric" ? "Numeric answer" : "Your answer"}</label><input className="question-input" id={`answer-input-${index}`} inputMode={question.type === "numeric" ? "decimal" : "text"} maxLength={500} value={attempt.answers?.[index] || ""} disabled={inputDisabled} onChange={(event) => onChoose(index, event.target.value)} placeholder={question.type === "numeric" ? "Enter a number" : "Type your answer"} /></div>}
    {answerMode === "lock_on_answer" && question.type === "mcq" && locked && !submitted && <p className="field-hint">Answer locked after your first selection.</p>}
    {submitted && <p className="field-hint">Question submitted and locked.</p>}
    <FeedbackPanel feedback={feedback} />
    {showCheck && !submitted && <button className="button button-outline question-check" type="button" disabled={disabled} onClick={() => onSubmit(index)}>{submitLabel}<Check size={15} /></button>}
  </article>;
}

export default function ExamRunner({ id }) {
  const [attempt, setAttempt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState(0);
  const [examView, setExamView] = useState("single");
  const [left, setLeft] = useState(null);
  const [questionLeft, setQuestionLeft] = useState({});
  const [saveMessage, setSaveMessage] = useState("");
  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [flagged, setFlagged] = useState(new Set());
  const queue = useRef(Promise.resolve());
  const failed = useRef({});
  const autoSubmitted = useRef(false);
  const submitRef = useRef(null);
  const submittingRef = useRef(false);
  const refreshing = useRef(false);

  const applyAttempt = (data, initial = false) => {
    setAttempt(data);
    setLeft(data.remaining);
    setQuestionLeft(data.question_remaining || {});
    const mode = data.exam_config?.mode || "classic";
    if (mode === "sequential") {
      setCurrent(data.current_index || 0);
    } else if (initial && (mode === "classic" || mode === "one_and_all")) {
      // A background timer refresh must not move the student away from the
      // question they are currently reading. Only initial recovery chooses
      // the first unanswered question.
      const firstUnanswered = data.questions.findIndex((_, index) => !data.answers?.[index]);
      setCurrent(firstUnanswered < 0 ? 0 : firstUnanswered);
    }
  };

  const load = async (initial = false) => {
    if (refreshing.current) return;
    refreshing.current = true;
    if (initial) setLoading(true);
    setError("");
    try {
      const data = await api(`attempts/${id}`);
      applyAttempt(data, initial);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
      refreshing.current = false;
    }
  };

  useEffect(() => { autoSubmitted.current = false; setExamView("single"); load(true); }, [id]);

  const send = (index, value) => {
    const attemptId = attempt.id;
    queue.current = queue.current
      .then(() => api(`attempts/${attemptId}/answer`, { index, value }, "PUT"))
      .then(() => { delete failed.current[index]; setSaveMessage(""); })
      .catch(() => { failed.current[index] = value; setSaveMessage("An answer could not be saved. Reconnect and retry before submitting."); });
  };

  const choose = (index, value) => {
    if (!attempt || attempt.result || submitting) return;
    if ((attempt.locked || []).includes(index) || (attempt.submitted || []).includes(index)) return;
    const question = attempt.questions[index];
    const answerMode = question.answer_mode || attempt.exam_config?.answer_mode || "editable";
    setAttempt((previous) => ({
      ...previous,
      answers: { ...previous.answers, [index]: value },
      locked: answerMode === "lock_on_answer" && question.type === "mcq"
        ? [...new Set([...(previous.locked || []), index])]
        : previous.locked,
    }));
    send(index, value);
  };

  const flushAnswers = async (attemptId) => {
    await queue.current;
    for (const [index, value] of Object.entries(failed.current)) {
      try {
        await api(`attempts/${attemptId}/answer`, { index: Number(index), value }, "PUT");
        if (failed.current[index] === value) delete failed.current[index];
      } catch {
        failed.current[index] = value;
      }
    }
    if (Object.keys(failed.current).length) throw new Error("Some answers are not saved. Reconnect and retry before submitting.");
  };

  const submit = async (automatic = false) => {
    if (!attempt || attempt.result || submittingRef.current) return;
    const attemptId = attempt.id;
    submittingRef.current = true;
    setSubmitOpen(false);
    setSubmitting(true);
    setError("");
    try {
      await flushAnswers(attemptId);
      const result = await api(`attempts/${attemptId}/submit`, {});
      failed.current = {};
      applyAttempt(result);
      setSaveMessage("");
    } catch (requestError) {
      const message = errorMessage(requestError);
      autoSubmitted.current = false;
      if (automatic) {
        try {
          const latest = await api(`attempts/${attemptId}`);
          applyAttempt(latest);
        } catch {
          // Preserve the original submission error if reconciliation fails.
        }
      }
      setError(message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };
  submitRef.current = submit;

  const submitQuestion = async (index) => {
    if (!attempt || attempt.result || submittingRef.current) return;
    const attemptId = attempt.id;
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      await flushAnswers(attemptId);
      const data = await api(`attempts/${attemptId}/questions/${index}/submit`, {});
      applyAttempt(data);
      setSaveMessage("");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!attempt || attempt.result) return undefined;
    const overallEnd = attempt.remaining == null ? null : Date.now() + attempt.remaining * 1000;
    const questionEnds = Object.fromEntries(Object.entries(attempt.question_remaining || {}).map(([index, seconds]) => [index, Date.now() + seconds * 1000]));
    let overallFinished = false;
    const tick = () => {
      if (overallEnd != null) {
        const remaining = Math.max(0, (overallEnd - Date.now()) / 1000);
        setLeft(remaining);
        if (remaining <= 0 && !overallFinished) {
          overallFinished = true;
          if (!autoSubmitted.current) {
            autoSubmitted.current = true;
            submitRef.current?.(true);
          }
        }
      }
      let questionExpired = false;
      const next = {};
      for (const [index, end] of Object.entries(questionEnds)) {
        const remaining = Math.max(0, (end - Date.now()) / 1000);
        next[index] = remaining;
        if (remaining <= 0) questionExpired = true;
      }
      setQuestionLeft(next);
      if (questionExpired && !refreshing.current) load();
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [attempt?.id, !!attempt?.result, attempt?.remaining, attempt?.question_remaining]);

  useEffect(() => {
    const onKey = (event) => {
      if (!attempt || attempt.result || event.target.matches("input, textarea, select")) return;
      const mode = attempt.exam_config?.mode || "classic";
      if (mode !== "classic" && mode !== "one_and_all") return;
      if (mode === "one_and_all" && examView !== "single") return;
      if (event.key === "ArrowRight") setCurrent((value) => Math.min(attempt.questions.length - 1, value + 1));
      if (event.key === "ArrowLeft") setCurrent((value) => Math.max(0, value - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [attempt, examView]);

  const downloadSummary = () => {
    if (!attempt?.result) return;
    const lines = [`EXAMIFY — ${attempt.title}`, `Score: ${attempt.result.score} / ${attempt.result.max}`, `Duration: ${formatDuration(attempt.duration_seconds)}`, "", ...attempt.questions.map((question, index) => `Q${index + 1}: ${question.question}${question.reference ? `\nReference: ${question.reference}` : ""}\nStatus: ${attempt.result.rows[index]?.status}\nYour answer: ${answerText(question, attempt.answers?.[index])}\nCorrect answer: ${correctAnswer(question)}`)];
    const url = URL.createObjectURL(new Blob([lines.join("\n\n")], { type: "text/plain" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${attempt.title.replace(/[^a-z0-9]/gi, "-").toLowerCase()}-result.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const shareSummary = async () => {
    if (!attempt?.result) return;
    const text = `EXAMIFY — ${attempt.title}: ${attempt.result.score} / ${attempt.result.max}`;
    try {
      if (navigator.share) await navigator.share({ title: "My Examify result", text });
      else await navigator.clipboard.writeText(text);
      setSaveMessage("Result summary copied to your clipboard.");
    } catch { setSaveMessage("Sharing is unavailable in this browser."); }
  };

  if (loading && !attempt) return <main className="exam-runner"><DataSkeleton variant="list" count={1} label="Preparing your examination" /></main>;
  if (error && !attempt) return <main className="exam-runner"><div className="empty-state runner-error"><ShieldCheck size={28} /><h2>We couldn’t open this examination</h2><p>{error}</p><div className="modal-actions"><Link className="button button-ghost" href="/dashboard">Dashboard</Link><button className="button button-primary" type="button" onClick={() => load(true)}>Try again</button></div></div></main>;
  if (!attempt) return null;

  const config = attempt.exam_config || {};
  const mode = config.mode || "classic";
  const sequential = mode === "sequential";
  const batch = mode === "batch";
  const oneAndAll = mode === "one_and_all";
  const allView = batch || (oneAndAll && examView === "all");
  const questions = attempt.questions || [];
  if (!questions.length) return <main className="exam-runner"><div className="empty-state"><h2>No questions in this attempt</h2></div></main>;
  const currentIndex = sequential
    ? Math.min(attempt.current_index ?? current, questions.length - 1)
    : Math.max(0, Math.min(current, questions.length - 1));
  const answered = questions.filter((_, index) => attempt.answers?.[index]).length;
  const progress = (answered / questions.length) * 100;
  const globalDisabled = submitting || !!attempt.result;
  const modeLabel = sequential
    ? "ONE QUESTION AT A TIME · SUBMIT EACH"
    : oneAndAll ? "ONE & ALL · TWO INTERACTIVE VIEWS" : batch ? "ALL QUESTIONS TOGETHER" : "CLASSIC EXAM";
  const checkEnabled = sequential || oneAndAll || config.feedback === "immediate";
  const lastSubmitted = (attempt.submitted || []).at(-1);
  const lastFeedback = sequential && lastSubmitted != null ? attempt.feedbacks?.[lastSubmitted] : null;

  const palette = <aside className="question-palette"><h3>QUESTION PALETTE</h3><div className="palette-grid">{questions.map((_, index) => <button type="button" key={index} disabled={sequential} className={`${attempt.answers?.[index] ? "answered" : ""} ${currentIndex === index ? "current" : ""} ${flagged.has(index) ? "flagged" : ""} ${(attempt.submitted || []).includes(index) ? "submitted" : ""}`} onClick={() => { if (!sequential) { setCurrent(index); if (allView) document.getElementById(`question-${index + 1}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); } }} aria-current={currentIndex === index ? "step" : undefined} aria-label={`Question ${index + 1}${attempt.answers?.[index] ? ", answered" : ""}${flagged.has(index) ? ", flagged" : ""}`}>{index + 1}{flagged.has(index) && <span className="palette-flag" aria-hidden="true" />}</button>)}</div><div className="palette-legend"><span><i className="answered" /> Answered</span><span><i /> Unanswered</span><span><i className="flagged" /> Flagged</span></div><button className="button button-primary submit-button" type="button" onClick={() => setSubmitOpen(true)}>Submit examination</button><p className="field-hint palette-note">{sequential ? "Submit each question to unlock the next one." : oneAndAll ? "Both views share answers and question checks. Submit the whole exam once at the end." : "You can review and change answers before submission unless locked."}</p></aside>;

  return <main className="exam-runner">
    <header className="exam-runner-header"><div className="exam-runner-title"><Link href="/dashboard" aria-label="Examify dashboard"><Brand compact /></Link><div><h1>{attempt.title}</h1><p>{attempt.result ? "COMPLETED ATTEMPT" : `${answered} OF ${questions.length} ANSWERED · ${modeLabel}`}</p></div></div>{!attempt.result && <div className="exam-header-actions">{left != null && <span className={`timer-box ${left < 60 ? "timer-low" : ""}`} role="timer" aria-live="off" aria-label={`Time remaining ${formatTime(left)}`}><Timer size={16} />{formatTime(left)}</span>}<button className="button button-ghost button-small" type="button" onClick={() => setSubmitOpen(true)}>Submit</button></div>}</header>
    {attempt.result ? <div className="exam-runner-layout result-layout"><ResultView attempt={attempt} onDownload={downloadSummary} onShare={shareSummary} error={error} /></div> : <div className={`exam-runner-layout ${allView ? "batch-layout" : ""} ${oneAndAll ? "one-and-all-layout" : ""}`}>
      <section className="question-area">
        {oneAndAll && <div className="exam-view-switch"><div className="exam-view-tabs" role="tablist" aria-label="One and all examination views"><button type="button" role="tab" aria-selected={examView === "single"} className={examView === "single" ? "active" : ""} onClick={() => setExamView("single")}>Question by question</button><button type="button" role="tab" aria-selected={examView === "all"} className={examView === "all" ? "active" : ""} onClick={() => setExamView("all")}>All questions</button></div><p className="field-hint exam-view-hint">Both views are editable and share answers and question checks. Switching views does not change this fixed exam layout.</p></div>}
        <div className="question-progress"><span>{allView ? `${questions.length} QUESTIONS · ${oneAndAll ? "TWO VIEWS · ONE FINAL SUBMISSION" : "ONE FINAL SUBMISSION"}` : `QUESTION ${currentIndex + 1} / ${questions.length}`}</span><span>{Math.round(progress)}% COMPLETE</span></div><div className="progress-track"><span style={{ width: `${progress}%` }} /></div>
        {allView ? <div className="batch-question-list">{questions.map((question, index) => <QuestionCard key={index} question={question} index={index} attempt={attempt} disabled={globalDisabled} onChoose={choose} onSubmit={submitQuestion} showCheck={checkEnabled} remaining={questionLeft[index]} />)}</div> : <>
          {lastFeedback && <FeedbackPanel feedback={lastFeedback} />}
          <QuestionCard question={questions[currentIndex]} index={currentIndex} attempt={attempt} disabled={globalDisabled || (sequential && currentIndex !== attempt.current_index)} onChoose={choose} onSubmit={submitQuestion} showCheck={checkEnabled} remaining={questionLeft[currentIndex]} submitLabel={sequential ? (currentIndex === questions.length - 1 ? "Submit & finish" : "Submit & next question") : "Check & submit question"} />
          <div className="question-tools"><button className={`flag-button ${flagged.has(currentIndex) ? "flagged" : ""}`} type="button" aria-pressed={flagged.has(currentIndex)} onClick={() => setFlagged((previous) => { const next = new Set(previous); if (next.has(currentIndex)) next.delete(currentIndex); else next.add(currentIndex); return next; })}><Flag size={14} />{flagged.has(currentIndex) ? "Flagged for review" : "Flag for review"}</button><span className="save-state">{saveMessage || "Answers save automatically"}</span></div>
          <div className="question-navigation">{sequential ? <><span className="field-hint">The next question unlocks after this submission.</span><button className="button button-ghost" type="button" onClick={() => setSubmitOpen(true)}>Finish exam early</button></> : <><button className="button button-ghost" type="button" disabled={currentIndex === 0} onClick={() => setCurrent(currentIndex - 1)}><ArrowLeft size={15} /> Previous</button><button className="button button-outline" type="button" onClick={() => setSubmitOpen(true)}>Review & submit</button><button className="button button-primary" type="button" disabled={currentIndex === questions.length - 1} onClick={() => setCurrent(currentIndex + 1)}>Next <ArrowRight size={15} /></button></>}</div>
        </>}
      </section>
      {palette}
    </div>}
    {!attempt.result && <><StatusMessage>{saveMessage && saveMessage.includes("could not") ? saveMessage : ""}</StatusMessage><StatusMessage>{error}</StatusMessage></>}
    <Modal open={submitOpen} onClose={() => setSubmitOpen(false)} title="Submit this examination?" className="submit-modal"><p>You have answered <strong>{answered} of {questions.length}</strong> questions. {questions.length - answered > 0 ? `${questions.length - answered} will be marked unanswered.` : "All questions have an answer."}</p><div className="modal-note">{oneAndAll ? "Question checks lock individual questions. This final button submits the whole exam once and calculates your result on the server." : "Once submitted, answers are locked and your result is calculated by the server."}</div><StatusMessage>{error}</StatusMessage><div className="modal-actions"><button className="button button-ghost" type="button" onClick={() => setSubmitOpen(false)}>Keep working</button><button className="button button-primary" type="button" onClick={() => submit()} disabled={submitting}>{submitting ? "Submitting…" : "Confirm submission"}<Check size={15} /></button></div></Modal>
  </main>;
}

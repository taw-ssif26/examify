"use client";

import { useId } from "react";
import { makeExamConfig } from "@/lib/examConfig";

/** Creator controls shared by collection creation and private exam setup. */
export default function ExamConfigForm({ value, onChange, questionCount = 0, disabled = false }) {
  const id = useId().replace(/:/g, "");
  const config = makeExamConfig(value);
  const update = (key, next) => {
    const updated = { ...config, [key]: next };
    if (key === "mode" && next === "classic" && updated.timing === "question") updated.timing = "none";
    onChange(updated);
  };
  const fieldId = (name) => `${id}-${name}`;

  const changeTiming = (timing) => {
    const next = { ...config, timing };
    if (timing === "batch" && !next.batch_minutes) next.batch_minutes = 30;
    onChange(next);
  };

  return <div className="exam-config-form" aria-label="Examination behavior settings">
    <div className="form-grid exam-config-grid">
      <div className="field">
        <label htmlFor={fieldId("mode")}>Question delivery</label>
        <select id={fieldId("mode")} className="input" value={config.mode} disabled={disabled} onChange={(event) => update("mode", event.target.value)}>
          <option value="sequential">One at a time — submit each question</option>
          <option value="one_and_all">One &amp; all — interactive question and scrolling views</option>
          <option value="batch">All questions together — one final submission</option>
          <option value="classic">One at a time — navigate and submit at the end</option>
        </select>
        <span className="field-hint">{config.mode === "one_and_all" ? "Both views share answers and question checks; the exam layout stays fixed." : "Sequential mode advances only after a question is submitted."}</span>
      </div>
      <div className="field">
        <label htmlFor={fieldId("timing")}>Timer</label>
        <select id={fieldId("timing")} className="input" value={config.timing} disabled={disabled} onChange={(event) => changeTiming(event.target.value)}>
          <option value="none">No timer</option>
          <option value="batch">One timer for the whole exam</option>
          <option value="question" disabled={config.mode === "classic"}>A separate timer for each question</option>
        </select>
        <span className="field-hint">Per-question timers are available in sequential, batch, and One &amp; all delivery.</span>
      </div>
      {config.timing === "batch" && <div className="field">
        <label htmlFor={fieldId("batch-minutes")}>Whole-exam duration (minutes)</label>
        <input id={fieldId("batch-minutes")} className="input" type="number" min="1" max="600" value={config.batch_minutes || 30} disabled={disabled} onChange={(event) => update("batch_minutes", event.target.value)} />
        <span className="field-hint">The server submits the attempt when this timer expires.</span>
      </div>}
      {config.timing === "question" && <div className="field">
        <label htmlFor={fieldId("question-seconds")}>Default seconds per question</label>
        <input id={fieldId("question-seconds")} className="input" type="number" min="1" max="3600" value={config.question_seconds} disabled={disabled} onChange={(event) => update("question_seconds", event.target.value)} />
        <span className="field-hint">A question can override this with its own time_seconds value in JSON.</span>
      </div>}
      <div className="field">
        <label htmlFor={fieldId("count")}>Questions to include</label>
        <input id={fieldId("count")} className="input" type="number" min="0" max={questionCount} value={config.count} disabled={disabled} onChange={(event) => update("count", event.target.value)} />
        <span className="field-hint">0 includes all {questionCount} uploaded questions; otherwise choose a subset.</span>
      </div>
      <div className="field">
        <label htmlFor={fieldId("question-order")}>Question order</label>
        <select id={fieldId("question-order")} className="input" value={config.question_order} disabled={disabled} onChange={(event) => update("question_order", event.target.value)}>
          <option value="serial">Original / serial order</option>
          <option value="random">Random order</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor={fieldId("option-order")}>MCQ option order</label>
        <select id={fieldId("option-order")} className="input" value={config.option_order} disabled={disabled} onChange={(event) => update("option_order", event.target.value)}>
          <option value="original">Original option order</option>
          <option value="random">Shuffle options</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor={fieldId("answer-mode")}>Answer changes</label>
        <select id={fieldId("answer-mode")} className="input" value={config.answer_mode} disabled={disabled} onChange={(event) => update("answer_mode", event.target.value)}>
          <option value="editable">Editable until question submission</option>
          <option value="lock_on_submit">Lock when the question is submitted</option>
          <option value="lock_on_answer">Lock MCQ on first selection</option>
        </select>
        <span className="field-hint">For text and numeric questions, locking begins at submission.</span>
      </div>
      <div className="field">
        <label htmlFor={fieldId("feedback")}>Answer feedback</label>
        <select id={fieldId("feedback")} className="input" value={config.feedback} disabled={disabled} onChange={(event) => update("feedback", event.target.value)}>
          <option value="final">Show answers after the whole exam</option>
          <option value="immediate">Show feedback after each question check</option>
        </select>
        <span className="field-hint">In batch mode, use Check answer for immediate feedback; final submission still scores everything.</span>
      </div>
      <label className="checkbox exam-negative-toggle"><input type="checkbox" checked={config.negative_marking} disabled={disabled} onChange={(event) => update("negative_marking", event.target.checked)} /> Apply negative marking</label>
      <p className="field-hint full">When enabled, each question uses its own negative_marks value. Set that value to 0 to exclude an individual question.</p>
    </div>
  </div>;
}

"use client";

import { useRef, useState } from "react";
import { ArrowRight, FileJson, ShieldCheck, Upload } from "lucide-react";
import MathText from "@/components/MathText";
import { StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { MAX_JSON_BYTES, MAX_BULK_QUESTIONS, normalizeContributionBank } from "@/lib/contributionJson";

const arrayExample = `[
  {
    "exam": "Medical Admission", "year": 2026,
    "subject": "Biology", "topic": "Human physiology",
    "question": {
      "type": "mcq", "question": "Question text?",
      "options": [{"id": "A", "text": "Option A"}, {"id": "B", "text": "Option B"}],
      "answer": "A"
    }
  }
]`;

const sharedExample = `{
  "exam": "Medical Admission", "year": 2026,
  "subject": "Biology", "topic": "Human physiology",
  "questions": [{
    "type": "mcq", "question": "Question text?",
    "options": [{"id": "A", "text": "Option A"}, {"id": "B", "text": "Option B"}],
    "answer": "A"
  }]
}`;

export default function BulkContributionUpload({ onSubmitted }) {
  const inputRef = useRef(null);
  const [fileName, setFileName] = useState("");
  const [questions, setQuestions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const readFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setQuestions([]);
    setError("");
    setMessage("");
    try {
      if (!file.size) throw new Error("The selected JSON file is empty.");
      if (file.size > MAX_JSON_BYTES) throw new Error("The JSON file must be 25 MB or smaller.");
      let parsed;
      try { parsed = JSON.parse(await file.text()); }
      catch { throw new Error("This file is not valid JSON. Check the commas, quotes, and brackets.");
      }
      setQuestions(normalizeContributionBank(parsed));
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  };

  const submit = async () => {
    if (!questions.length) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await api("contributions/bulk", { questions });
      setMessage(result.message || `${questions.length} questions submitted as one batch for moderator review.`);
      setQuestions([]);
      setFileName("");
      if (inputRef.current) inputRef.current.value = "";
      onSubmitted?.();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return <section className="panel bulk-upload-panel" aria-labelledby="bulk-upload-title">
    <div className="panel-head"><div><h3 id="bulk-upload-title">Upload a whole JSON question bank</h3><p className="field-hint">One file becomes one moderated batch.</p></div><FileJson size={19} /></div>
    <div className="panel-body bulk-upload-body">
      <div className="integration-banner"><ShieldCheck size={18} /><div><strong>Nothing is published automatically</strong><p>Every question in the file stays private until a moderator approves the entire batch.</p></div></div>
      <details className="bulk-format-help">
        <summary>Accepted JSON formats and an example</summary>
        <div className="bulk-format-grid">
          <div><h4>Array of complete questions</h4><pre>{arrayExample}</pre></div>
          <div><h4>Shared exam details + questions array</h4><pre>{sharedExample}</pre></div>
        </div>
        <p className="field-hint">Options may also be a simple array of strings. Each question needs an exam, year, subject, topic, question text, at least two options, and an answer matching an option id.</p>
      </details>
      <label className="bulk-file-picker" htmlFor="bulk-question-file">
        <Upload size={22} />
        <span><strong>Choose a .json file</strong><small>Up to {MAX_BULK_QUESTIONS.toLocaleString()} questions · 25 MB maximum</small></span>
        <input ref={inputRef} id="bulk-question-file" type="file" accept=".json,application/json" onChange={readFile} />
      </label>
      {fileName && <p className="bulk-file-name">{fileName}</p>}
      {questions.length > 0 && <div className="bulk-preview" aria-live="polite">
        <div className="bulk-preview-heading"><strong>{questions.length.toLocaleString()} valid questions</strong><span>Ready for one batch review</span></div>
        {questions.slice(0, 3).map((item, index) => <div className="bulk-preview-item" key={index}><span>{index + 1}</span><div><strong>{item.exam} · {item.year}</strong><MathText text={item.question.question} /></div></div>)}
        {questions.length > 3 && <p className="field-hint">And {questions.length - 3} more questions in this file.</p>}
      </div>}
      <StatusMessage tone={message ? "success" : "error"}>{message || error}</StatusMessage>
      <button className="button button-primary" type="button" onClick={submit} disabled={!questions.length || saving}>
        {saving ? "Uploading batch…" : questions.length ? `Upload ${questions.length.toLocaleString()} questions as one batch` : "Choose a JSON file to continue"}<ArrowRight size={15} />
      </button>
    </div>
  </section>;
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Copy, FileJson, FolderOpen, Plus, Save, Upload } from "lucide-react";
import AppShell, { WorkspaceError } from "@/components/AppShell";
import { LoadingBlock, StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import useHome from "@/lib/useHome";

const PROMPT = `Convert the questions in my images/text to JSON only (no markdown, no extra text):\n{"schema_version":"1.0","title":"...","questions":[{"type":"mcq|text|numeric","question":"...","options":[{"id":"A","text":"..."}],"answer":"option id or value","accepted":[],"tolerance":0,"explanation":"","marks":1,"negative_marks":0}]}\nKeep the original wording and language. Never invent an answer; if unknown or unreadable, set "answer" to "" so I can fix it.`;

const emptyManual = { title: "", type: "mcq", question: "", options: ["", "", "", ""], answer: "A", textAnswer: "", explanation: "", marks: 1, negativeMarks: 0 };

export default function QuestionBank() {
  const { home, error, loading, refresh } = useHome();
  const [mode, setMode] = useState("import");
  const [json, setJson] = useState("");
  const [manual, setManual] = useState(emptyManual);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState("error");
  const [template, setTemplate] = useState("");

  useEffect(() => { setTemplate(new URLSearchParams(window.location.search).get("template") || ""); }, []);

  const notify = (text, nextTone = "success") => { setMessage(text); setTone(nextTone); };

  const importQuestions = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const data = JSON.parse(json);
      await api("collections", data);
      setJson("");
      notify("Question collection validated and saved.");
      await refresh();
    } catch (requestError) {
      notify(requestError instanceof SyntaxError ? "Invalid JSON. Check the syntax and try again." : errorMessage(requestError), "error");
    } finally { setSaving(false); }
  };

  const saveManual = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const options = manual.type === "mcq" ? manual.options.map((text, index) => ({ id: String.fromCharCode(65 + index), text: text.trim() })).filter((option) => option.text) : [];
      if (manual.type === "mcq" && (options.length < 2 || !options.some((option) => option.id === manual.answer))) throw new Error("Add at least two options and choose a valid correct answer.");
      const answer = manual.type === "mcq" ? manual.answer : manual.textAnswer.trim();
      if (!answer) throw new Error("Enter the correct answer before saving.");
      const payload = { schema_version: "1.0", title: manual.title.trim(), questions: [{ type: manual.type, question: manual.question.trim(), options, answer, accepted: [], tolerance: 0, explanation: manual.explanation.trim(), marks: Number(manual.marks), negative_marks: Number(manual.negativeMarks) }] };
      await api("collections", payload);
      setManual(emptyManual);
      notify("Question saved to a new collection.");
      await refresh();
    } catch (requestError) { notify(errorMessage(requestError), "error"); } finally { setSaving(false); }
  };

  const copyPrompt = async () => {
    try { await navigator.clipboard.writeText(PROMPT); notify("AI conversion prompt copied."); } catch { notify("Clipboard access is unavailable. Select the prompt manually.", "error"); }
  };

  const updateManual = (key, value) => setManual((previous) => ({ ...previous, [key]: value }));
  const updateOption = (index, value) => setManual((previous) => ({ ...previous, options: previous.options.map((option, optionIndex) => optionIndex === index ? value : option) }));

  return (
    <AppShell title="Question Bank">
      {loading ? <LoadingBlock label="Opening your question bank" /> : error ? <WorkspaceError error={error} onRetry={refresh} /> : <>
        <div className="page-heading"><div><div className="eyebrow"><span />QUESTION BANK / CREATOR</div><h2>Build with precision.</h2><p>Import validated questions or create a new one manually. Every saved collection can become an examination.</p></div><span className="badge emerald">{home.collections.length} COLLECTIONS</span></div>
        {template && <div className="integration-banner"><FileJson size={17} /><div><strong>Template format selected</strong><p>“{template}” is a design preview. Create your own validated questions below to build the examination.</p></div></div>}
        <div className="builder-layout">
          <section className="panel builder-panel">
            <div className="panel-head"><div className="mode-tabs"><button type="button" className={mode === "import" ? "active" : ""} onClick={() => setMode("import")}>Import JSON</button><button type="button" className={mode === "manual" ? "active" : ""} onClick={() => setMode("manual")}>Manual entry</button></div><FileJson size={18} /></div>
            <div className="panel-body">
              {mode === "import" ? <form className="form-grid" onSubmit={importQuestions}>
                <div className="field full"><div className="import-toolbar"><span><Upload size={14} /> Paste or upload a JSON collection</span><button className="text-link" type="button" onClick={copyPrompt}><Copy size={13} /> Copy AI prompt</button></div><textarea value={json} onChange={(event) => setJson(event.target.value)} placeholder={'{\n  "schema_version": "1.0",\n  "title": "My examination",\n  "questions": [...]\n}'} required /><span className="field-hint">Supports MCQ, text, and numeric questions. The API validates every question before saving.</span></div>
                <div className="field full"><label htmlFor="json-file">Import a .json file</label><input id="json-file" type="file" accept=".json,application/json" onChange={async (event) => { const file = event.target.files?.[0]; if (file) setJson(await file.text()); }} /></div>
                <div className="full"><StatusMessage tone={tone}>{message}</StatusMessage><button className="button button-primary" type="submit" disabled={saving || !json}>{saving ? "Validating…" : "Validate and save"}<Save size={15} /></button></div>
              </form> : <form className="form-grid" onSubmit={saveManual}>
                <div className="field full"><label htmlFor="manual-title">Collection title</label><input id="manual-title" value={manual.title} onChange={(event) => updateManual("title", event.target.value)} placeholder="e.g. Physics revision set" required /></div>
                <div className="field"><label htmlFor="manual-type">Question type</label><select id="manual-type" value={manual.type} onChange={(event) => updateManual("type", event.target.value)}><option value="mcq">Multiple choice</option><option value="text">Text answer</option><option value="numeric">Numeric answer</option></select></div>
                <div className="field"><label htmlFor="manual-marks">Marks</label><input id="manual-marks" type="number" min="0.1" max="100" step="0.1" value={manual.marks} onChange={(event) => updateManual("marks", event.target.value)} /></div>
                <div className="field full"><label htmlFor="manual-question">Question</label><textarea id="manual-question" value={manual.question} onChange={(event) => updateManual("question", event.target.value)} placeholder="Write the question clearly" required /></div>
                {manual.type === "mcq" ? <div className="field full"><span className="field-label">Options and correct answer</span>{manual.options.map((option, index) => <div className="option-editor" key={index}><span>{String.fromCharCode(65 + index)}</span><input value={option} onChange={(event) => updateOption(index, event.target.value)} placeholder={`Option ${String.fromCharCode(65 + index)}`} aria-label={`Option ${String.fromCharCode(65 + index)}`} /><label><input type="radio" name="correct-option" checked={manual.answer === String.fromCharCode(65 + index)} onChange={() => updateManual("answer", String.fromCharCode(65 + index))} /> Correct</label></div>)}</div> : <div className="field full"><label htmlFor="manual-answer">Correct answer</label><input id="manual-answer" value={manual.textAnswer} onChange={(event) => updateManual("textAnswer", event.target.value)} placeholder={manual.type === "numeric" ? "Enter the numeric answer" : "Enter the accepted answer"} required /></div>}
                <div className="field"><label htmlFor="manual-negative">Negative marks</label><input id="manual-negative" type="number" min="0" max="100" step="0.1" value={manual.negativeMarks} onChange={(event) => updateManual("negativeMarks", event.target.value)} /></div>
                <div className="field full"><label htmlFor="manual-explanation">Explanation (optional)</label><textarea id="manual-explanation" value={manual.explanation} onChange={(event) => updateManual("explanation", event.target.value)} placeholder="Help students understand the correct answer" /></div>
                <div className="full"><StatusMessage tone={tone}>{message}</StatusMessage><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save question collection"}<Save size={15} /></button></div>
              </form>}
            </div>
          </section>
          <aside className="panel builder-sidebar"><div className="panel-head"><h3>Creation workflow</h3><span>01—03</span></div><div className="panel-body builder-steps"><div className="builder-step active"><span>01</span><div><strong>Add content</strong><p>Import JSON or write a question manually.</p></div></div><div className="builder-step"><span>02</span><div><strong>Validate</strong><p>The server checks answers and question structure.</p></div></div><div className="builder-step"><span>03</span><div><strong>Start an exam</strong><p>Configure timing and begin your attempt.</p></div></div></div></aside>
        </div>
        <section className="panel collection-panel"><div className="panel-head"><h3>Your collections</h3><span>{home.collections.length} SAVED</span></div><div className="panel-body">{home.collections.length ? <div className="collection-list">{home.collections.map((collection) => <div className="collection-row" key={collection.id}><span className="activity-icon"><FolderOpen size={16} /></span><div><strong>{collection.title}</strong><p>{collection.count} {collection.count === 1 ? "question" : "questions"} · Private collection</p></div><Link className="button button-outline button-small" href={`/exams?collection=${collection.id}`}>Open <ArrowRight size={13} /></Link></div>)}</div> : <div className="empty-state compact-empty"><BookOpen size={25} /><h3>No collections yet</h3><p>Save your first JSON or manual question collection above.</p></div>}</div></section>
      </>}
    </AppShell>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";

const PROMPT = `Convert the questions in my images/text to JSON only (no markdown, no extra text):
{"schema_version":"1.0","title":"...","questions":[{"type":"mcq|text|numeric","question":"...","options":[{"id":"A","text":"..."}],"answer":"option id or value","explanation":"","marks":1,"negative_marks":0}]}
Keep the original wording and language. Never invent an answer; if unknown or unreadable, set "answer" to "" so I can fix it.`;

async function api(path, body, method = body ? "POST" : "GET") {
  const r = await fetch("/api/" + path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(Array.isArray(d.detail)
    ? d.detail.map(e => `${e.loc.slice(1).map(x => typeof x === "number" ? x + 1 : x).join(" › ")}: ${e.msg}`).join("\n")
    : d.detail || "Server unavailable. It may be waking up; retry in a minute.");
  return d;
}

export default function App() {
  const [home, setHome] = useState(null), [att, setAtt] = useState(null), [msg, setMsg] = useState("");
  const [json, setJson] = useState(""), [cfg, setCfg] = useState({ count: 0, minutes: 0, shuffle: true });
  const [left, setLeft] = useState(null);
  const queue = useRef(Promise.resolve()), failed = useRef({});
  const run = fn => async e => { e?.preventDefault(); setMsg(""); try { await fn(e); } catch (x) { setMsg(x.message); } };
  const refresh = async () => setHome(await api("home"));
  const open = data => { failed.current = {}; setAtt(data); setLeft(data.remaining); history.replaceState(null, "", "?attempt=" + data.id); };

  useEffect(() => { run(async () => {
    await refresh();
    const id = new URLSearchParams(location.search).get("attempt");
    if (id) open(await api("attempts/" + id));
  })(); }, []);

  const send = (index, value) => {
    const id = att.id;
    queue.current = queue.current.then(() => api(`attempts/${id}/answer`, { index, value }, "PUT"))
      .then(() => { delete failed.current[index]; setMsg(""); })
      .catch(() => { failed.current[index] = value; setMsg("Answer not saved. Check your connection."); });
  };
  const choose = (i, v) => { setAtt(a => ({ ...a, answers: { ...a.answers, [i]: v } })); send(i, v); };
  const submit = async () => {
    Object.entries(failed.current).forEach(([i, v]) => send(+i, v));
    await queue.current;
    if (Object.keys(failed.current).length && left > 0) throw new Error("Some answers are unsaved. Retry.");
    setAtt(await api(`attempts/${att.id}/submit`, {}));
  };

  useEffect(() => {
    if (!att || att.result || att.remaining == null) return;
    const end = Date.now() + att.remaining * 1000;
    let done = false;
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000)); setLeft(s);
      if (!s && !done) { done = true; api(`attempts/${att.id}/submit`, {}).then(setAtt).catch(() => { done = false; }); }
    }, 1000);
    return () => clearInterval(t);
  }, [att?.id, !!att?.result]);

  const error = msg && <pre style={{ whiteSpace: "pre-wrap", color: "#d33" }}>{msg}</pre>;

  if (!home) return <main><h1>Examify</h1>
    <form onSubmit={run(async e => {
      const f = Object.fromEntries(new FormData(e.target));
      const token = new URLSearchParams(location.search).get("verify");
      if (e.nativeEvent.submitter.value === "register") return setMsg((await api("register", f)).message);
      await api("login", { ...f, token }); history.replaceState(null, "", "/"); await refresh();
    })}>
      <input className="full" name="email" type="email" placeholder="Email" required />
      <input className="full" name="password" type="password" placeholder="Password (8+ characters)" minLength={8} required />
      <button value="login">Sign in</button> <button value="register">Register</button>
    </form>{error}</main>;

  if (att) return <main>
    <button onClick={run(async () => { await queue.current; await refresh(); setAtt(null); history.replaceState(null, "", "/"); })}>← Home</button>
    <h2>{att.title}</h2>
    {att.result ? <h3>Score: {att.result.score} / {att.result.max}</h3>
      : <div className="timer">{left == null ? "Untimed" : `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, "0")} left`}</div>}
    {att.questions.map((q, i) => <section key={i}>
      <p>{i + 1}. {q.question}</p>
      {q.type === "mcq" ? q.options.map(o => <label key={o.id}>
        <input type="radio" name={"q" + i} disabled={!!att.result} checked={att.answers[i] === o.id} onChange={() => choose(i, o.id)} /> {o.text}</label>)
        : <input className="full" maxLength={500} disabled={!!att.result} value={att.answers[i] || ""} onChange={e => choose(i, e.target.value)} />}
      {att.result && <p><b>{att.result.rows[i].status}</b> ({att.result.rows[i].marks}). Answer: {q.options.find(o => o.id === q.answer)?.text || q.answer}. {q.explanation}</p>}
    </section>)}
    {!att.result && <button className="full" onClick={run(async () => { if (confirm("Submit the exam?")) await submit(); })}>Submit exam</button>}
    {error}</main>;

  return <main><h1>Examify</h1>
    <button onClick={run(async () => { await api("logout", {}); setHome(null); })}>Sign out</button>
    <section><h3>Import questions</h3>
      <button onClick={run(async () => { await navigator.clipboard.writeText(PROMPT); setMsg("Prompt copied."); })}>Copy AI prompt</button>
      <input type="file" accept=".json" onChange={run(async e => setJson(await e.target.files[0].text()))} />
      <textarea rows={8} value={json} onChange={e => setJson(e.target.value)} placeholder="Paste JSON" />
      <button onClick={run(async () => { await api("collections", JSON.parse(json)); setJson(""); await refresh(); })}>Validate and save</button>
      {error}</section>
    <section><h3>Start an exam</h3>
      <label>Questions (0 = all) <input type="number" min="0" value={cfg.count} onChange={e => setCfg({ ...cfg, count: +e.target.value })} /></label>
      <label>Minutes (0 = untimed) <input type="number" min="0" max="600" value={cfg.minutes} onChange={e => setCfg({ ...cfg, minutes: +e.target.value })} /></label>
      <label><input type="checkbox" checked={cfg.shuffle} onChange={e => setCfg({ ...cfg, shuffle: e.target.checked })} /> Shuffle</label>
      {home.collections.map(c => <button className="full" key={c.id} onClick={run(async () => open(await api("attempts", { ...cfg, collection_id: c.id })))}>{c.title} ({c.count})</button>)}
    </section>
    <section><h3>History</h3>{home.attempts.map(a => <button className="full" key={a.id} onClick={run(async () => open(await api("attempts/" + a.id)))}>{a.title}: {a.score ?? "open"}</button>)}</section>
  </main>;
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, Plus, Search } from "lucide-react";
import { StatusMessage } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

export default function HomePractice() {
  const router = useRouter();
  const [banks, setBanks] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api("practice/banks").then((data) => active && setBanks(data.banks || [])).catch((requestError) => active && setError(errorMessage(requestError))).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  const search = (event) => {
    event.preventDefault();
    router.push(`/practice${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}`);
  };

  return <section className="section home-practice" id="practice"><div className="section-shell"><div className="section-inline-heading"><div><div className="eyebrow"><span />PRACTICE / PUBLIC BANKS</div><h3>Previous years. Your way to practice.</h3></div><Link className="text-link" href="/practice">Open practice browser <ArrowRight size={14} /></Link></div><div className="home-practice-layout"><div className="home-practice-copy"><p>Medical admission and community question banks, searchable and filterable by exam, subject, topic, or year—or practice everything overall.</p><form className="practice-search" onSubmit={search}><div className="input search-input"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search MAT 26, Biology, Heat…" aria-label="Search public question banks" /></div><button className="button button-primary button-small" type="submit">Search</button></form><Link className="button button-outline" href="/contribute"><Plus size={15} /> Contribute a public question</Link><p className="field-hint">Student submissions are reviewed before publication.</p></div><div className="home-bank-list">{loading ? <div className="home-bank-loading">Loading public question banks…</div> : banks.length ? banks.slice(0, 3).map((bank) => <Link className="home-bank-card" href={`/practice?exam=${encodeURIComponent(bank.exam)}`} key={bank.exam}><div><BookOpen size={19} /><span>{bank.year_min || "Any"} — {bank.year_max || "Any"}</span></div><h4>{bank.exam}</h4><p>{bank.count.toLocaleString()} public questions</p><span className="text-link">Practice this bank <ArrowRight size={13} /></span></Link>) : <div className="empty-state compact-empty"><BookOpen size={24} /><h3>No public banks yet</h3><p>Be the first to contribute a question.</p></div>}</div></div><StatusMessage>{error}</StatusMessage></div></section>;
}

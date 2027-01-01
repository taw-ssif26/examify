"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, BarChart3, BookOpen, Check, Clock3, FileText, ShieldCheck, Target } from "lucide-react";
import Brand, { BrandMark } from "@/components/Brand";
import Navigation from "@/components/Navigation";
import HomePractice from "@/components/HomePractice";
import MathText from "@/components/MathText";
import { NewYearBanner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

function ProductPreview({ question, loading, error, onRetry }) {
  return <div className="product-preview" aria-label="EKJAM product preview">
    <div className="product-preview-top"><span>PRODUCT / LIVE PREVIEW</span><span className="preview-live"><i />READ ONLY</span></div>
    <div className="product-preview-body">
      <aside className="preview-rail" aria-hidden="true">
        <div className="preview-rail-brand"><BrandMark size={19} />EKJAM</div>
        <div className="preview-rail-item active"><BookOpen size={12} />Practice</div>
        <div className="preview-rail-item"><FileText size={12} />Examinations</div>
        <div className="preview-rail-item"><BarChart3 size={12} />Performance</div>
      </aside>
      <div className="preview-question">
        {loading ? <div className="preview-empty" role="status"><BookOpen size={25} /><h3>Opening a real question</h3><p>Loading the public question bank…</p></div> : error ? <div className="preview-empty"><ShieldCheck size={25} /><h3>Live preview unavailable</h3><p>{error}</p><button className="button button-outline button-small" type="button" onClick={onRetry}>Try again</button></div> : question ? <>
          <div className="preview-question-meta"><span>{question.exam || "PUBLIC PRACTICE"}</span><span>{question.year || "LIVE"}</span></div>
          <h2><MathText text={question.question} /></h2>
          <div className="preview-options" aria-label="Read-only question options">{(question.options || []).map((option) => <div className="preview-option" key={option.id}><b>{option.id}</b><span><MathText text={option.text} /></span></div>)}</div>
          <div className="preview-question-foot"><span>{question.subject || question.topic || "Question bank"}</span><Link href="/practice">Open live practice <ArrowUpRight size={12} /></Link></div>
        </> : <div className="preview-empty"><BookOpen size={25} /><h3>No public questions yet</h3><p>The preview will use real question-bank content when it is available.</p><Link className="button button-outline button-small" href="/contribute">Contribute a question</Link></div>}
      </div>
    </div>
  </div>;
}

function Footer() {
  return <footer className="landing-footer" id="about">
    <div className="landing-shell landing-footer-grid">
      <div className="landing-footer-brand"><Link href="/" aria-label="EKJAM home"><Brand /></Link><p>A focused place to practise, examine yourself, and understand your progress.</p></div>
      <div className="landing-footer-column"><h3>Platform</h3><Link href="/practice">Practice</Link><Link href="/catalog">Explore examinations</Link><Link href="/leaderboard">Leaderboard</Link></div>
      <div className="landing-footer-column"><h3>EKJAM</h3><Link href="/#about">About</Link><Link href="/developer">Meet the Developer</Link><Link href="/templates">Templates</Link></div>
      <div className="landing-footer-column"><h3>Account</h3><Link href="/login">Log in</Link><Link href="/register">Create account</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></div>
    </div>
    <div className="landing-shell landing-footer-bottom"><span>© 2026 EKJAM · BUILT FOR PURPOSEFUL PREPARATION</span><a href="#top">Back to top <ArrowUpRight size={12} /></a></div>
  </footer>;
}

export default function LandingPage() {
  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState("");
  const [question, setQuestion] = useState(null);
  const [questionLoading, setQuestionLoading] = useState(true);
  const [questionError, setQuestionError] = useState("");

  const loadPreview = async () => {
    setQuestionLoading(true); setQuestionError("");
    try {
      const data = await api("practice/questions?page_size=1");
      setQuestion(data.questions?.[0] || null);
    } catch (error) { setQuestionError(errorMessage(error)); }
    finally { setQuestionLoading(false); }
  };

  useEffect(() => {
    let active = true;
    api("stats").then((data) => active && setStats(data)).catch((error) => active && setStatsError(errorMessage(error)));
    loadPreview();
    return () => { active = false; };
  }, []);

  const metric = (value, label) => <div className="landing-metric"><div className="landing-metric-value">{value == null ? "—" : Number(value).toLocaleString()}</div><div className="landing-metric-label">{label}</div></div>;

  return <main className="landing-page" id="top">
    <Navigation variant="landing" />
    <NewYearBanner />
    <section className="landing-hero">
      <div className="landing-shell landing-hero-grid">
        <div className="landing-hero-copy">
          <div className="eyebrow"><span />EKJAM / ACADEMIC WORKSPACE</div>
          <h1>Prepare with purpose.<span>Perform with confidence.</span></h1>
          <p>Practise with focus. Take considered examinations. See your progress clearly—all in one calm, capable academic workspace.</p>
          <div className="landing-hero-actions"><Link className="button button-primary" href="/practice">Start Practising <ArrowRight size={16} /></Link><Link className="button button-outline" href="#explore">Explore EKJAM <ArrowUpRight size={15} /></Link></div>
          <div className="landing-assurance"><span><ShieldCheck size={14} />Free access</span><span><Target size={14} />Real progress insights</span><span><BookOpen size={14} />Curated question banks</span></div>
        </div>
        <ProductPreview question={question} loading={questionLoading} error={questionError} onRetry={loadPreview} />
      </div>
    </section>

    <section className="landing-metrics" aria-label="Live platform statistics">
      <div className="landing-shell landing-metrics-inner">{metric(stats?.examinations, "Examinations")}{metric(stats?.questions, "Questions")}{metric(stats?.students, "Students")}{metric(stats?.attempts, "Completed attempts")}</div>
      {statsError && <p className="landing-shell landing-metrics-note">Live metrics are unavailable right now. No placeholder statistics are shown.</p>}
    </section>

    <section className="landing-section" id="explore">
      <div className="landing-shell">
        <div className="landing-section-head"><div className="section-heading"><div className="eyebrow"><span />A MORE DELIBERATE WAY TO PREPARE</div><h2>Everything you need.<br /><span>Nothing you don’t.</span></h2><p>EKJAM brings practice, examination, and reflection into one focused workflow.</p></div><Link className="text-link" href="/catalog">Browse the catalog <ArrowRight size={14} /></Link></div>
        <div className="feature-grid">
          <article className="feature-card"><div className="feature-card-top"><BookOpen size={20} /><span className="feature-number">01 / PRACTISE</span></div><h3>Learn by doing.</h3><p>Search real question banks and build a practice set around the subjects, topics, and years that matter to you.</p><Link className="text-link" href="/practice">Start practising <ArrowRight size={13} /></Link></article>
          <article className="feature-card"><div className="feature-card-top"><FileText size={20} /><span className="feature-number">02 / EXAMINE</span></div><h3>Make every attempt count.</h3><p>Take focused examinations with clear navigation, accurate timers, and server-scored results.</p><Link className="text-link" href="/exams">Explore examinations <ArrowRight size={13} /></Link></article>
          <article className="feature-card"><div className="feature-card-top"><BarChart3 size={20} /><span className="feature-number">03 / UNDERSTAND</span></div><h3>See what needs work.</h3><p>Review real scores, topic performance, timing, and question-level feedback without decorative guesswork.</p><Link className="text-link" href="/performance">View performance <ArrowRight size={13} /></Link></article>
        </div>
      </div>
    </section>

    <HomePractice />

    <section className="landing-section story-section">
      <div className="landing-shell story-grid">
        <div className="story-copy"><div className="eyebrow"><span />THE HUMAN STORY</div><h2>Built for one.<span>Shared with everyone.</span></h2><p>EKJAM began as a student’s attempt to make preparation simpler. Today, that same purpose belongs to every learner.</p><Link className="button button-outline" href="/developer">Meet the Developer <ArrowUpRight size={15} /></Link></div>
        <div className="story-portrait"><img src="/images/md-abu-tawsif.jpg" alt="Md Abu Tawsif, developer of EKJAM" loading="lazy" /><div className="story-portrait-caption"><strong>MD ABU TAWSIF</strong><span>STUDENT · DEVELOPER</span></div></div>
      </div>
    </section>

    <section className="free-access" aria-labelledby="free-access-title"><div className="landing-shell free-access-inner"><div><div className="eyebrow"><span />FREE ACCESS / ALWAYS</div><h2 id="free-access-title">EKJAM is free to use.<br />Built for every learner.</h2><p>No paywall. No subscription. Just a thoughtful place to prepare, practise, and improve.</p></div><Link className="button" href="/register">Create your free account <ArrowRight size={15} /></Link></div></section>

    <section className="final-cta-new"><div className="landing-shell"><div className="eyebrow"><span />YOUR NEXT CHAPTER</div><h2>Your next step starts here.</h2><p>Choose a question. Set your pace. See how far you can go.</p><Link className="button button-primary" href="/practice">Start Preparing <ArrowRight size={16} /></Link></div></section>
    <Footer />
  </main>;
}

"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Database,
  GraduationCap,
  Layers3,
  Menu,
  Settings2,
  ShieldCheck,
  Trophy,
  Users,
  X,
} from "lucide-react";
import Brand, { BrandMark } from "@/components/Brand";
import { Modal, Reveal, SectionHeading } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { arenaPreviews, templatePreviews } from "@/lib/preview-data";

const features = [
  {
    number: "01",
    title: "Examination Engine",
    copy: "A flexible examination environment with configurable timers, question ordering, scoring, and feedback.",
    icon: Settings2,
    image: true,
  },
  {
    number: "02",
    title: "Question Bank",
    copy: "An organised repository for academic questions, previous-year questions, and curated collections.",
    icon: Database,
  },
  {
    number: "03",
    title: "Competitive Arena",
    copy: "Public examinations, rankings, leaderboards, and academic competitions in one disciplined environment.",
    icon: Trophy,
  },
  {
    number: "04",
    title: "Personal Intelligence",
    copy: "Performance analytics, weak-topic identification, examination history, and progress tracking.",
    icon: BrainCircuit,
  },
  {
    number: "05",
    title: "Exam Creator",
    copy: "Create, customise, save, and publish examinations with precise control over the experience.",
    icon: Layers3,
  },
  {
    number: "06",
    title: "Teacher Portal",
    copy: "Create examinations, manage students, and schedule academic assessments without the friction.",
    icon: GraduationCap,
  },
];

const particles = Array.from({ length: 18 }, (_, index) => ({
  left: `${(index * 37 + 11) % 100}%`,
  top: `${(index * 53 + 17) % 100}%`,
  animationDelay: `${(index % 7) * 0.8}s`,
  animationDuration: `${7 + (index % 5)}s`,
}));

function StatCounter({ value, label }) {
  const [display, setDisplay] = useState(typeof value === "number" ? value : null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (typeof value !== "number") {
      setDisplay(null);
      return undefined;
    }
    if (reduceMotion) {
      setDisplay(value);
      return undefined;
    }
    let frame;
    const started = performance.now();
    const duration = 900;
    const tick = (now) => {
      const progress = Math.min((now - started) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(value * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduceMotion]);

  return (
    <div className="stat">
      <div className="stat-value">{display == null ? "—" : display.toLocaleString()}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function Hero({ reduceMotion }) {
  const enter = (delay = 0, y = 22) => ({
    initial: reduceMotion ? false : { opacity: 0, y },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.72, delay, ease: [0.22, 1, 0.36, 1] },
  });

  return (
    <section className="hero" id="top">
      <motion.img
        className="hero-image"
        src="/images/hero-citadel.jpg"
        alt=""
        initial={reduceMotion ? false : { opacity: 0, scale: 1.04 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 1.5, ease: "easeOut" }}
      />
      <div className="hero-shade" />
      <div className="hero-grid" />
      <div className="particle-field" aria-hidden="true">
        {particles.map((particle, index) => <i key={index} style={particle} />)}
      </div>
      <div className="hero-side-code" aria-hidden="true">EKJAM / 001<br />ACADEMIC CITADEL<br />EST. 2026</div>
      <div className="hero-inner">
        <motion.div className="hero-mark" {...enter(0.15, 12)}><BrandMark size={42} /></motion.div>
        <motion.div className="eyebrow hero-eyebrow" {...enter(0.28)}><span />THE NEXT STANDARD OF EXAMINATION</motion.div>
        <motion.h1 {...enter(0.38, 30)}>Knowledge is power.<br /><em>Mastery is everything.</em></motion.h1>
        <motion.p className="hero-copy" {...enter(0.52)}>An intelligent examination ecosystem built for those who refuse to settle for ordinary preparation.</motion.p>
        <motion.div className="hero-actions" {...enter(0.64)}>
          <Link className="button button-primary" href="/dashboard">Enter EKJAM <ArrowUpRight size={17} /></Link>
          <a className="button button-ghost" href="#experience">Explore the Platform <ChevronDown size={16} /></a>
        </motion.div>
        <motion.div className="hero-trust" {...enter(0.78, 14)}>
          <span><ShieldCheck size={15} /> Structured examinations</span>
          <span><Trophy size={15} /> Competitive practice</span>
          <span><BarChart3 size={15} /> Personal progress tracking</span>
        </motion.div>
      </div>
      <a className="scroll-cue" href="#platform-stats" aria-label="Scroll to platform statistics"><span>SCROLL TO DISCOVER</span><i /></a>
      <div className="hero-coordinates" aria-hidden="true">23.8°N / 90.4°E<br />KNOWLEDGE / DISCIPLINE / MASTERY</div>
    </section>
  );
}

function Navigation({ menuOpen, setMenuOpen, scrolled }) {
  const links = [
    { label: "Explore", href: "#experience" },
    { label: "Examinations", href: "#examinations" },
    { label: "Question Bank", href: "/question-bank" },
    { label: "Leaderboards", href: "/leaderboard" },
    { label: "About", href: "#about" },
  ];
  return (
    <>
      <header className={`site-nav ${scrolled ? "is-scrolled" : ""}`}>
        <div className="nav-inner">
          <Link href="/" className="nav-brand" aria-label="EKJAM home"><Brand /></Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            {links.map((link) => <a key={link.label} href={link.href}>{link.label}</a>)}
          </nav>
          <div className="nav-actions">
            <Link className="nav-login" href="/login">Log In</Link>
            <Link className="button button-small button-outline" href="/register">Get Started <ArrowUpRight size={14} /></Link>
          </div>
          <button className="menu-toggle" type="button" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen}>
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </header>
      <AnimatePresence>
        {menuOpen && (
          <motion.div className="mobile-menu" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            <div className="mobile-menu-top"><Brand /><button className="icon-button" type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={22} /></button></div>
            <nav aria-label="Mobile navigation">
              {links.map((link, index) => (
                <motion.a key={link.label} href={link.href} onClick={() => setMenuOpen(false)} initial={{ opacity: 0, x: -18 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.05 }}>
                  <span>0{index + 1}</span>{link.label}<ArrowUpRight size={19} />
                </motion.a>
              ))}
            </nav>
            <div className="mobile-menu-actions"><Link className="button button-primary" href="/register">Get Started <ArrowRight size={16} /></Link><Link className="button button-ghost" href="/login">Log In</Link></div>
            <div className="mobile-menu-foot">KNOWLEDGE IS POWER. MASTERY IS EVERYTHING.</div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function Experience() {
  return (
    <section className="section experience" id="experience">
      <div className="section-shell">
        <Reveal><SectionHeading eyebrow="THE EKJAM EXPERIENCE" title={<>One institution.<br /><span>Every academic advantage.</span></>} copy="From the first question to the final ranking, EKJAM brings every part of your academic journey into focus." /></Reveal>
        <div className="feature-layout">
          {features.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <Reveal key={feature.title} delay={(index % 3) * 0.07} className={`feature-reveal ${index === 0 ? "feature-wide" : ""}`}>
                <article className={`feature-panel ${feature.image ? "feature-image" : ""}`}>
                  {feature.image && <img src="/images/emerald-corridor.jpg" alt="Dark architectural corridor illuminated by emerald light" loading="lazy" />}
                  <div className="feature-panel-top"><span className="feature-number">{feature.number}</span><Icon size={20} strokeWidth={1.4} /></div>
                  <div className="feature-panel-bottom"><h3>{feature.title}</h3><p>{feature.copy}</p><span className="feature-line" /></div>
                </article>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function ExaminationShowcase({ onSelect }) {
  const rail = useRef(null);
  const move = (direction) => rail.current?.scrollBy({ left: direction * Math.min(420, rail.current.clientWidth * 0.8), behavior: "smooth" });
  return (
    <section className="section showcase" id="examinations">
      <div className="section-shell">
        <Reveal className="showcase-heading-row">
          <SectionHeading eyebrow="EXAMINATION SHOWCASE" title={<>Choose your<br /><span>next challenge.</span></>} copy="Purpose-built formats for admission, revision, speed, and focused practice." />
          <div className="carousel-controls"><button type="button" onClick={() => move(-1)} aria-label="Previous examinations"><ChevronLeft size={19} /></button><button type="button" onClick={() => move(1)} aria-label="Next examinations"><ChevronRight size={19} /></button></div>
        </Reveal>
        <div className="preview-notice"><span className="preview-dot" /> Template formats are design previews. Live examination inventory connects to your backend.</div>
        <div className="exam-rail" ref={rail}>
          {templatePreviews.slice(0, 5).map((template, index) => (
            <article className={`exam-template exam-template-${template.accent}`} key={template.id}>
              <div className="template-art"><span>0{index + 1}</span><div className="template-orbit" /><BrandMark size={46} /></div>
              <div className="template-body">
                <div className="template-category">{template.category}<span>PREVIEW</span></div>
                <h3>{template.title}</h3>
                <p>{template.subject}</p>
                <div className="template-meta"><span><BookOpen size={14} />{template.questions} questions</span><span><Clock3 size={14} />{template.duration ? `${template.duration} min` : "Untimed"}</span></div>
                <button type="button" className="text-link" onClick={() => onSelect(template)}>View template <ArrowUpRight size={15} /></button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Arena() {
  return (
    <section className="arena-section" id="arena">
      <img className="arena-background" src="/images/arena-architecture.jpg" alt="Monumental dark academic arena illuminated by emerald light" loading="lazy" />
      <div className="arena-overlay" />
      <div className="section-shell arena-inner">
        <Reveal className="arena-copy">
          <div className="eyebrow"><span />THE ARENA</div>
          <h2>Preparation builds knowledge.<br /><em>Competition reveals mastery.</em></h2>
          <p>Enter a space where disciplined practice meets meaningful academic competition.</p>
          <Link className="button button-outline" href="/leaderboard">Enter the Arena <ArrowUpRight size={16} /></Link>
        </Reveal>
        <Reveal className="arena-panel" delay={0.12}>
          <div className="arena-panel-head"><span>COMPETITION DESK</span><span className="live-label"><i /> PREVIEW</span></div>
          <div className="arena-list">
            {arenaPreviews.map((item) => <div className="arena-row" key={item.id}><div><strong>{item.title}</strong><span>{item.meta}</span></div><span className="arena-type">{item.type}</span></div>)}
          </div>
          <div className="arena-empty"><Trophy size={22} strokeWidth={1.3} /><div><strong>Live rankings are not connected yet</strong><p>Real competitions and performer rankings will appear here when the Arena API is enabled.</p></div></div>
          <div className="arena-panel-foot"><span>NO FABRICATED RANKINGS</span><span>API INTEGRATION POINT</span></div>
        </Reveal>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="site-footer" id="about">
      <div className="section-shell footer-grid">
        <div className="footer-brand"><Link href="/"><Brand /></Link><p>A new standard of examination.<br />Built for ambitious minds.</p><span className="footer-status"><i /> ACADEMIC ECOSYSTEM</span></div>
        <div className="footer-column"><h4>Platform</h4><a href="#experience">Explore</a><a href="#examinations">Examinations</a><Link href="/question-bank">Question Bank</Link><Link href="/leaderboard">Leaderboards</Link></div>
        <div className="footer-column"><h4>Resources</h4><Link href="/templates">Templates</Link><Link href="/performance">Performance</Link><Link href="/dashboard">Student Dashboard</Link><a href="mailto:hello@ekjam.academy">Contact</a></div>
        <div className="footer-column"><h4>Legal</h4><Link href="/terms">Terms & Conditions</Link><Link href="/privacy">Privacy Policy</Link><Link href="/login">Account Access</Link></div>
      </div>
      <div className="section-shell footer-bottom"><span>© 2026 EKJAM. ALL RIGHTS RESERVED.</span><span>KNOWLEDGE / DISCIPLINE / MASTERY</span><a href="#top">BACK TO TOP <ArrowUpRight size={13} /></a></div>
    </footer>
  );
}

export default function LandingPage() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState("");
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 28);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const verify = new URLSearchParams(window.location.search).get("verify");
    if (verify) window.location.replace(`/login?verify=${encodeURIComponent(verify)}`);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    let active = true;
    api("stats").then((data) => active && setStats(data)).catch((error) => active && setStatsError(errorMessage(error)));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menuOpen]);

  return (
    <main className="landing-page">
      <Navigation menuOpen={menuOpen} setMenuOpen={setMenuOpen} scrolled={scrolled} />
      <Hero reduceMotion={reduceMotion} />
      <section className="stats-section" id="platform-stats">
        <div className="section-shell">
          <div className="stats-topline"><span>PLATFORM / LIVE METRICS</span><span className={stats ? "live-label" : "live-label muted"}><i />{stats ? "CONNECTED" : statsError ? "BACKEND OFFLINE" : "CONNECTING"}</span></div>
          <div className="stats-grid">
            <StatCounter value={stats?.examinations} label="Total examinations" />
            <StatCounter value={stats?.questions} label="Questions in the bank" />
            <StatCounter value={stats?.students} label="Active students" />
            <StatCounter value={stats?.attempts} label="Completed attempts" />
          </div>
          {statsError && <p className="stats-note">Live metrics are unavailable right now. No placeholder statistics are shown.</p>}
        </div>
      </section>
      <Experience />
      <ExaminationShowcase onSelect={setSelectedTemplate} />
      <Arena />
      <section className="final-cta">
        <img src="/images/hero-citadel.jpg" alt="" loading="lazy" />
        <div className="final-cta-shade" />
        <Reveal className="final-cta-inner"><div className="eyebrow"><span />YOUR JOURNEY / YOUR STANDARD</div><h2>Your next chapter<br /><em>begins here.</em></h2><p>Enter a new standard of academic preparation.</p><Link className="button button-primary" href="/register">Begin Your Journey <ArrowUpRight size={17} /></Link></Reveal>
      </section>
      <Footer />
      <Modal open={!!selectedTemplate} onClose={() => setSelectedTemplate(null)} title={selectedTemplate?.title || "Template preview"} className="template-modal">
        {selectedTemplate && <div className="template-modal-content"><div className="template-category">{selectedTemplate.category}<span>DESIGN PREVIEW</span></div><p>{selectedTemplate.description}</p><div className="template-meta"><span><BookOpen size={15} />{selectedTemplate.questions} questions</span><span><Clock3 size={15} />{selectedTemplate.duration ? `${selectedTemplate.duration} min` : "Untimed"}</span><span><ShieldCheck size={15} />{selectedTemplate.difficulty}</span></div><div className="modal-note">This is a template format preview, not a live examination. Connect the template API to publish and participate.</div><Link className="button button-primary" href={`/question-bank?template=${selectedTemplate.id}`}>Build a similar exam <ArrowRight size={16} /></Link></div>}
      </Modal>
    </main>
  );
}

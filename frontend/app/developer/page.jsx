import Link from "next/link";
import { ArrowRight, ArrowUpRight, BookOpen, UserRound } from "lucide-react";
import AppShell from "@/components/AppShell";

export const metadata = {
  title: "Meet the Developer",
  description: "Meet Md Abu Tawsif, the student developer behind Examify.",
};

const interests = [
  ["01", "Python"],
  ["02", "Artificial intelligence"],
  ["03", "Automation"],
  ["04", "Mathematics"],
  ["05", "Software development"],
];

export default function DeveloperPage() {
  return <AppShell title="Meet the Developer" allowAnonymous>
    <div className="developer-page">
      <section className="developer-hero" aria-labelledby="developer-title">
        <div className="developer-hero-copy">
          <div className="eyebrow"><span />MEET THE DEVELOPER / 01</div>
          <h1 id="developer-title">A student who decided to build <em>something better.</em></h1>
          <p className="developer-hero-intro">Examify wasn’t built by a company trying to sell another educational product. It was built by a student who experienced the same problems as its users.</p>
          <div className="developer-hero-actions">
            <a className="button button-primary" href="#story">Read the story <ArrowRight size={16} /></a>
            <Link className="button button-outline" href="/practice"><BookOpen size={15} /> Practice with Examify</Link>
          </div>
          <div className="developer-hero-meta"><span>STUDENT</span><span>PROGRAMMER</span><span>TECHNOLOGY ENTHUSIAST</span></div>
        </div>
        <div className="developer-portrait-frame">
          <div className="developer-portrait-top"><span>PROFILE / 001</span><span>PERSONAL PROJECT</span></div>
          <img className="developer-portrait" src="/images/md-abu-tawsif.jpg" alt="Md Abu Tawsif, developer of Examify" width="1440" height="3200" fetchPriority="high" />
          <div className="developer-portrait-caption"><span>MD ABU TAWSIF</span><span>DEVELOPER, EXAMIFY</span></div>
        </div>
      </section>

      <section className="developer-section developer-story" id="story" aria-labelledby="developer-story-title">
        <div className="developer-section-heading">
          <div className="eyebrow"><span />02 / THE STORY</div>
          <h2 id="developer-story-title">Built by a student.<br /><em>Inspired by a student’s needs.</em></h2>
        </div>
        <div className="developer-story-grid">
          <div className="developer-story-copy">
            <p>Hi, I’m <strong>Md Abu Tawsif</strong>, the developer behind Examify.</p>
            <p>I’m a student, programmer, and technology enthusiast who enjoys building things that solve real problems.</p>
            <p>Examify started as a personal project. I wanted a better way to practise, evaluate my preparation, and identify the areas where I needed improvement. Instead of waiting for the perfect platform to come along, I decided to build one myself.</p>
            <p>What began as a tool for my own preparation gradually evolved into something I thought could be useful to many other students.</p>
            <p>And that’s why I decided to make Examify accessible to everyone, completely free.</p>
          </div>
          <aside className="developer-story-aside" aria-label="Project origin">
            <span>ORIGIN / PERSONAL</span>
            <strong>One student’s preparation problem became a platform for everyone.</strong>
            <p>A personal project shaped by the problems I experienced as a student.</p>
            <div className="developer-code-line"><i /> status: shared_with_everyone</div>
          </aside>
        </div>
      </section>

      <section className="developer-section developer-why" aria-labelledby="developer-why-title">
        <div className="developer-section-heading">
          <div className="eyebrow"><span />03 / WHY EXAMIFY</div>
          <h2 id="developer-why-title">Why I Built Examify</h2>
        </div>
        <div className="developer-why-grid">
          <div className="developer-why-copy">
            <p>I believe effective preparation should be accessible to everyone.</p>
            <p>Students shouldn’t have to struggle with scattered resources or unnecessary barriers just to practise and evaluate themselves.</p>
            <p>My goal was simple: build a platform that makes practising, testing, and understanding your preparation more convenient.</p>
            <p>Examify is my attempt to make that happen.</p>
          </div>
          <div className="developer-build-spec" aria-label="Examify preparation principles">
            <div className="developer-build-spec-head"><span>PREPARATION / REVISED</span><span>v.01</span></div>
            <div className="developer-spec-row"><span>01 / PRACTISE</span><strong>one convenient place</strong></div>
            <div className="developer-spec-row"><span>02 / EVALUATE</span><strong>meaningful feedback</strong></div>
            <div className="developer-spec-row"><span>03 / IMPROVE</span><strong>identify the gaps</strong></div>
            <p>Built around the student, not the other way around.</p>
          </div>
        </div>
      </section>

      <section className="developer-section developer-beyond" aria-labelledby="developer-beyond-title">
        <div className="developer-section-heading">
          <div className="eyebrow"><span />04 / BEYOND EXAMIFY</div>
          <h2 id="developer-beyond-title">A Little More About Me</h2>
        </div>
        <div className="developer-beyond-copy">
          <p>Beyond Examify, I’m interested in Python, artificial intelligence, automation, mathematics, and software development.</p>
          <div className="developer-interests" aria-label="Technical interests">{interests.map(([number, label]) => <span className="developer-interest" key={label}><span>{number}</span>{label}</span>)}</div>
          <p>I enjoy experimenting with ideas, learning new technologies, and turning concepts into working products.</p>
          <p className="developer-journey">I’m still learning, still building, and still improving. Examify is one part of that journey.</p>
        </div>
      </section>

      <section className="developer-note" aria-labelledby="developer-note-title">
        <div className="developer-section-heading">
          <div className="eyebrow"><span />05 / A NOTE TO YOU</div>
          <h2 id="developer-note-title">A Note to You</h2>
        </div>
        <div className="developer-note-copy">
          <p>Examify was originally built for one student: me.</p>
          <p>But I believe useful tools shouldn’t remain limited to the people who create them.</p>
          <p>If Examify makes your preparation even a little easier, then building it was worth it.</p>
          <p className="developer-signoff"><strong>Happy learning, and best of luck with your exams.</strong><br />— Md Abu Tawsif<br /><span>Developer, Examify</span></p>
        </div>
        <div className="developer-final-line">
          <div><span>PERSONAL NOTE / 006</span><strong>Built for myself. Shared with everyone.</strong></div>
          <Link className="button button-outline" href="/practice">Explore Examify <ArrowUpRight size={15} /></Link>
        </div>
      </section>
      <footer className="developer-footer"><Link href="/"><UserRound size={14} /> Back to home</Link><span>PERSONAL PROJECT / SHARED WITH PURPOSE</span></footer>
    </div>
  </AppShell>;
}

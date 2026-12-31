import Link from "next/link";
import Brand from "@/components/Brand";

export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return <main className="legal-page"><Link href="/"><Brand /></Link><div className="eyebrow legal-eyebrow"><span />EKJAM / LEGAL</div><h1>Privacy Policy</h1><p>Last updated: 31 December 2026</p><h2>Information we use</h2><p>EKJAM uses the account email, authentication session, question collections, and examination attempts needed to provide its core features.</p><h2>Your data</h2><p>Question collections and attempts are private to their owner unless a teacher explicitly publishes an examination. Public statistics and leaderboards contain aggregate counts and anonymous identifiers only. Public profiles require an explicit opt-in and never expose email addresses, passwords, answers, or private attempt details.</p><h2>Cookies and storage</h2><p>Authentication uses a secure HTTP-only session cookie. Browser preferences, such as theme, text size, and reduced motion, are stored locally only when you choose to save them. Avatars use validated object storage when configured.</p><h2>Contact</h2><p>Privacy questions can be sent to <a href="mailto:hello@ekjam.academy">hello@ekjam.academy</a>.</p><Link className="button button-outline" href="/">Return to EKJAM</Link></main>;
}

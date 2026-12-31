import Link from "next/link";
import Brand from "@/components/Brand";

export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return <main className="legal-page"><Link href="/"><Brand /></Link><div className="eyebrow legal-eyebrow"><span />EKJAM / LEGAL</div><h1>Privacy Policy</h1><p>Last updated: 31 December 2026</p><h2>Information we use</h2><p>EKJAM uses the account email, authentication session, question collections, and examination attempts needed to provide its core features.</p><h2>Your data</h2><p>Question collections and attempts are private to their owner in the current API. Public statistics contain aggregate counts only. Leaderboard entries use anonymous student identifiers.</p><h2>Cookies and storage</h2><p>Authentication uses an HTTP-only session cookie. Browser preferences, such as reduced motion, are stored locally only when you choose to save them.</p><h2>Contact</h2><p>Privacy questions can be sent to <a href="mailto:hello@ekjam.academy">hello@ekjam.academy</a>.</p><Link className="button button-outline" href="/">Return to EKJAM</Link></main>;
}

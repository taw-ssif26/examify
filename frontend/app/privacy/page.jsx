import Link from "next/link";
import Navigation from "@/components/Navigation";
import Brand from "@/components/Brand";

export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return <div className="legal-page-wrap"><Navigation variant="public" /><main className="legal-page"><Link href="/" aria-label="Examify home"><Brand /></Link><div className="eyebrow legal-eyebrow"><span />EXAMIFY / LEGAL</div><h1>Privacy Policy</h1><p>Last updated: 31 December 2026</p><h2>Information we use</h2><p>Examify uses the account email, authentication session, question collections, and examination attempts needed to provide its core features.</p><h2>Your data</h2><p>Question collections and attempts are private to their owner unless a teacher explicitly publishes an examination. Public statistics and leaderboards contain aggregate counts and anonymous identifiers only. Public profiles require an explicit opt-in and never expose email addresses, passwords, answers, or private attempt details.</p><h2>Cookies and storage</h2><p>Authentication uses a secure HTTP-only session cookie. Browser preferences, such as theme, text size, and reduced motion, are stored locally only when you choose to save them. Avatars use validated object storage when configured.</p><h2>Contact</h2><p>Privacy questions can be sent through the support email configured in your account settings.</p><Link className="button button-outline" href="/">Return to Examify</Link></main></div>;
}

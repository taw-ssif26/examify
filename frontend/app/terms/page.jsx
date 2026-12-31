import Link from "next/link";
import Brand from "@/components/Brand";

export const metadata = { title: "Terms and Conditions" };

export default function TermsPage() {
  return <main className="legal-page"><Link href="/"><Brand /></Link><div className="eyebrow legal-eyebrow"><span />EKJAM / LEGAL</div><h1>Terms & Conditions</h1><p>Last updated: 31 December 2026</p><h2>Using EKJAM</h2><p>EKJAM provides examination and academic practice tools. You are responsible for the questions you upload, the accuracy of your content, and your use of the platform.</p><h2>Accounts and content</h2><p>Keep your account credentials secure. Do not upload content that infringes another person’s rights or violates applicable law. You retain ownership of content you submit, subject to the platform’s operation and applicable terms.</p><h2>Results and availability</h2><p>Examination results are calculated by the configured scoring system. Live catalogs, competitions, analytics, and account integrations are provided only when their corresponding backend services are configured and available.</p><h2>Contact</h2><p>Questions about these terms can be sent to <a href="mailto:hello@ekjam.academy">hello@ekjam.academy</a>.</p><Link className="button button-outline" href="/">Return to EKJAM</Link></main>;
}

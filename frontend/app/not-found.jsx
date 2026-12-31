import Link from "next/link";
import { BrandMark } from "@/components/Brand";

export default function NotFound() {
  return <main className="initial-loader"><BrandMark size={54} /><div className="loader-wordmark">404 / LOST IN THE CITADEL</div><h1>This corridor does not exist.</h1><p>The page may have moved, or the address may be incorrect.</p><Link className="button button-primary" href="/">Return to EKJAM</Link></main>;
}

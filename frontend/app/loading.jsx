import { BrandMark } from "@/components/Brand";

export default function Loading() {
  return <main className="initial-loader" role="status" aria-live="polite"><div className="loader-mark"><BrandMark size={58} /><span className="loader-orbit" /></div><div className="loader-wordmark">EXAMIFY</div><div className="loader-line"><span /></div><p>PREPARING YOUR WORKSPACE</p></main>;
}

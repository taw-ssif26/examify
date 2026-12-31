import { BrandMark } from "@/components/Brand";

export default function Loading() {
  return <main className="initial-loader"><div className="loader-mark"><BrandMark size={58} /><span className="loader-orbit" /></div><div className="loader-wordmark">EKJAM</div><div className="loader-line"><span /></div><p>ENTERING THE ACADEMIC CITADEL</p></main>;
}

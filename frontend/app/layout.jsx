import { Inter, JetBrains_Mono, Manrope, Noto_Sans_Bengali } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import "./design-system.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono", display: "swap" });
const bengali = Noto_Sans_Bengali({ subsets: ["bengali"], variable: "--font-bengali", display: "swap" });

export const metadata = {
  title: { default: "EXAMIFY — Prepare with purpose", template: "%s · EXAMIFY" },
  description: "A focused space to practise, challenge yourself, and understand your preparation.",
};

const themeScript = `try{
  const legacy=localStorage.getItem('ekjam-theme');
  const saved=localStorage.getItem('examify-theme')||(legacy==='newyear'?'dark':legacy)||'system';
  const preference=['light','dark','system'].includes(saved)?saved:'system';
  const system=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';
  const resolved=preference==='system'?system:preference;
  const font=localStorage.getItem('examify-font-scale')||localStorage.getItem('ekjam-font-scale')||'100';
  const motion=localStorage.getItem('examify-reduce-motion')||localStorage.getItem('ekjam-reduce-motion');
  document.documentElement.dataset.theme=resolved;
  document.documentElement.dataset.themePreference=preference;
  document.documentElement.dataset.fontScale=font;
  if(motion===null?matchMedia('(prefers-reduced-motion: reduce)').matches:motion==='true')document.documentElement.classList.add('reduce-motion');
}catch(e){}`;

export default function Layout({ children }) {
  return <html lang="en" className={`${inter.variable} ${manrope.variable} ${jetbrainsMono.variable} ${bengali.variable}`} suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body>{children}</body>
  </html>;
}

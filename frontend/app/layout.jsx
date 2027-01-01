import { Creepster, IBM_Plex_Mono, Inter, Noto_Sans_Bengali, Space_Grotesk } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import "./design-system.css";
import "./doom.css";
import "./community.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-ibm-plex-mono", display: "swap" });
const creepster = Creepster({ subsets: ["latin"], weight: "400", variable: "--font-creepster", display: "swap" });
const bengali = Noto_Sans_Bengali({ subsets: ["bengali"], variable: "--font-bengali", display: "swap" });

export const metadata = {
  title: { default: "EKJAM — A new standard of examination", template: "%s · EKJAM" },
  description: "An intelligent examination ecosystem built for ambitious minds.",
};

const themeScript = `try{
  const legacy=localStorage.getItem('ekjam-theme');
  const saved=localStorage.getItem('examify-theme')||(legacy==='newyear'?'dark':legacy)||'dark';
  const preference=['light','dark','system'].includes(saved)?saved:'dark';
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
  return <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable} ${plexMono.variable} ${creepster.variable} ${bengali.variable}`} suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body>{children}</body>
  </html>;
}

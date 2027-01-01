import { Creepster, IBM_Plex_Mono, Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import "./workspace.css";
import "./profile.css";
import "./admin.css";
import "./developer.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-ibm-plex-mono", display: "swap" });
const creepster = Creepster({ subsets: ["latin"], weight: "400", variable: "--font-creepster", display: "swap" });

export const metadata = {
  title: { default: "EKJAM — A new standard of examination", template: "%s · EKJAM" },
  description: "An intelligent examination ecosystem built for ambitious minds.",
};

export default function Layout({ children }) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable} ${plexMono.variable} ${creepster.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `try{const t=localStorage.getItem('ekjam-theme')||'newyear';const f=localStorage.getItem('ekjam-font-scale')||'100';const r=localStorage.getItem('ekjam-reduce-motion');const resolved=t==='system'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):t;document.documentElement.dataset.theme=resolved;document.documentElement.dataset.themePreference=t;document.documentElement.dataset.fontScale=f;if(r===null?matchMedia('(prefers-reduced-motion: reduce)').matches:r==='true')document.documentElement.classList.add('reduce-motion')}catch(e){}` }} /></head>
      <body>{children}</body>
    </html>
  );
}

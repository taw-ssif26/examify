"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { applyTheme, resolveTheme, storedTheme } from "@/lib/theme";

export default function ThemeToggle({ className = "" }) {
  const [theme, setTheme] = useState("dark");
  const [preference, setPreference] = useState("system");

  useEffect(() => {
    const saved = storedTheme();
    const systemTheme = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    setPreference(saved);
    setTheme(resolveTheme(saved, systemTheme));
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const updateSystem = () => {
      if (storedTheme() === "system") {
        const resolved = media.matches ? "light" : "dark";
        setTheme(resolved);
        applyTheme("system", false);
      }
    };
    const sync = () => {
      const saved = storedTheme();
      setPreference(saved);
      setTheme(resolveTheme(saved));
    };
    media.addEventListener("change", updateSystem);
    window.addEventListener("examify-theme-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", updateSystem);
      window.removeEventListener("examify-theme-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setPreference(next);
    applyTheme(next);
  };

  const nextTheme = theme === "dark" ? "light" : "dark";
  return <button className={`theme-toggle ${className}`} type="button" onClick={toggle} aria-label={`Switch to ${nextTheme} theme`} title={`Switch to ${nextTheme} theme`}>
    {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
    <span>{preference === "system" ? "System" : nextTheme === "light" ? "Light" : "Dark"}</span>
  </button>;
}

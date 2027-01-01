export const THEME_STORAGE_KEY = "examify-theme";
export const MOTION_STORAGE_KEY = "examify-reduce-motion";
export const FONT_STORAGE_KEY = "examify-font-scale";
const LEGACY_THEME_KEY = "ekjam-theme";

function validTheme(value) {
  return value === "light" || value === "dark" || value === "system" ? value : null;
}

export function storedTheme() {
  if (typeof window === "undefined") return "system";
  const current = validTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  if (current) return current;
  const legacy = window.localStorage.getItem(LEGACY_THEME_KEY);
  // The retired seasonal preference is represented by the dark theme.
  return validTheme(legacy) || (legacy === "newyear" ? "dark" : "system");
}

export function resolveTheme(preference = "system", systemTheme) {
  const selected = validTheme(preference) || "system";
  if (selected !== "system") return selected;
  if (systemTheme) return systemTheme === "light" ? "light" : "dark";
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function applyTheme(theme, persist = true) {
  if (typeof window === "undefined") return;
  const preference = validTheme(theme) || "system";
  const resolved = resolveTheme(preference);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePreference = preference;
  if (persist) window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  window.dispatchEvent(new CustomEvent("examify-theme-change", { detail: { preference, resolved } }));
}

export function readThemeStorage() {
  return storedTheme();
}

export function readReducedMotionStorage() {
  if (typeof window === "undefined") return null;
  const value = window.localStorage.getItem(MOTION_STORAGE_KEY) || window.localStorage.getItem("ekjam-reduce-motion");
  return value == null ? null : value === "true";
}

export function readFontStorage() {
  if (typeof window === "undefined") return "100";
  return window.localStorage.getItem(FONT_STORAGE_KEY) || window.localStorage.getItem("ekjam-font-scale") || "100";
}

export function applyPreferences({ theme, motion, scale }, persist = false) {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  if (theme) applyTheme(theme, persist);
  if (motion != null) {
    root.classList.toggle("reduce-motion", motion);
    if (persist) window.localStorage.setItem(MOTION_STORAGE_KEY, String(motion));
  }
  if (scale) {
    root.dataset.fontScale = scale;
    if (persist) window.localStorage.setItem(FONT_STORAGE_KEY, scale);
  }
}

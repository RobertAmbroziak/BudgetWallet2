import { useSyncExternalStore } from "react";

/**
 * Interface language (Polish or English). Texts sit next to each other in the code: tr("Zapisz", "Save").
 * Changing the language re-mounts the routed page (see App.tsx), so plain tr() calls outside React
 * hooks (constants inside components, format helpers) pick the new language up too.
 */
export type Lang = "pl" | "en";

const STORAGE_KEY = "bw.lang";

function initialLang(): Lang {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "pl" || stored === "en") return stored;
  } catch {
    // storage unavailable
  }
  return navigator.language?.toLowerCase().startsWith("pl") === false ? "en" : "pl";
}

let current: Lang = initialLang();
const listeners = new Set<() => void>();
document.documentElement.lang = current;

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang) {
  if (lang === current) return;
  current = lang;
  document.documentElement.lang = lang;
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // storage unavailable: the choice lasts for this visit
  }
  listeners.forEach((listener) => listener());
}

/** Text in the current language. */
export function tr(pl: string, en: string): string {
  return current === "en" ? en : pl;
}

/** Locale for Intl formatters. */
export function locale(): string {
  return current === "en" ? "en-GB" : "pl-PL";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Current language as React state (re-renders on change). */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}

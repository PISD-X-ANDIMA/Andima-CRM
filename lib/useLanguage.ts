"use client";

import { useCallback, useEffect, useState } from "react";

export type AppLanguage = "EN" | "ID";

const STORAGE_KEY = "andima_lang";
const LANG_EVENT = "andima:lang-change";

export function getStoredLanguage(): AppLanguage {
  if (typeof window === "undefined") return "EN";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw?.toUpperCase() === "ID" ? "ID" : "EN";
  } catch {
    return "EN";
  }
}

export function setStoredLanguage(lang: AppLanguage) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors in restricted environments.
  }
  document.documentElement.lang = lang === "ID" ? "id" : "en";
  window.dispatchEvent(new CustomEvent<{ lang: AppLanguage }>(LANG_EVENT, { detail: { lang } }));
}

export function useLanguage() {
  const [lang, setLangState] = useState<AppLanguage>("EN");

  useEffect(() => {
    const current = getStoredLanguage();
    setLangState(current);
    document.documentElement.lang = current === "ID" ? "id" : "en";

    const onCustomChange = (event: Event) => {
      const next = (event as CustomEvent<{ lang?: AppLanguage }>).detail?.lang;
      if (next === "EN" || next === "ID") {
        setLangState(next);
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        const next: AppLanguage = event.newValue === "ID" ? "ID" : "EN";
        setLangState(next);
        document.documentElement.lang = next === "ID" ? "id" : "en";
      }
    };

    window.addEventListener(LANG_EVENT, onCustomChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(LANG_EVENT, onCustomChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    setStoredLanguage(next);
  }, []);

  return { lang, setLang };
}

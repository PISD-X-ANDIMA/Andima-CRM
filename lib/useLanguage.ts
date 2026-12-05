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
  const lower = lang === "ID" ? "id" : "en";
  try {
    window.localStorage.setItem(STORAGE_KEY, lower);
  } catch {
    // Ignore storage errors in restricted environments.
  }
  document.documentElement.lang = lower;
  window.dispatchEvent(new CustomEvent<{ lang: AppLanguage }>(LANG_EVENT, { detail: { lang } }));
  window.dispatchEvent(new CustomEvent( "andima_lang_change", { detail: lower }));
}

export function useLanguage() {
  const [lang, setLangState] = useState<AppLanguage>("EN");

  useEffect(() => {
    const current = getStoredLanguage();
    setLangState(current);
    document.documentElement.lang = current === "ID" ? "id" : "en";

    const onCustomChange = (event: Event) => {
      const rawDetail = (event as CustomEvent<any>).detail;
      const candidate =
        typeof rawDetail === "string"
          ? rawDetail
          : rawDetail?.lang;
      if (typeof candidate === "string") {
        const upper = candidate.toUpperCase();
        if (upper === "EN" || upper === "ID") {
          setLangState(upper);
        }
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        const next: AppLanguage = event.newValue?.toUpperCase() === "ID" ? "ID" : "EN";
        setLangState(next);
        document.documentElement.lang = next === "ID" ? "id" : "en";
      }
    };

    window.addEventListener(LANG_EVENT, onCustomChange);
    window.addEventListener("andima_lang_change", onCustomChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(LANG_EVENT, onCustomChange);
      window.removeEventListener("andima_lang_change", onCustomChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    setStoredLanguage(next);
  }, []);

  return { lang, setLang };
}

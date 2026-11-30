"use client";

import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { translations, type Language, type TranslationKey } from "../lib/i18n";
import { supabase } from "../lib/supabase";

const STORAGE_KEY = "bible-study-language";
const LANGUAGE_EVENT = "bible-study-language-change";

type LanguageContextValue = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: TranslationKey) => string;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);
let fallbackLanguage: Language = "en";

function getLanguageSnapshot(): Language {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "ro") return saved;
  } catch {
    // Browser storage may be unavailable.
  }
  return fallbackLanguage;
}

function getServerLanguageSnapshot(): Language {
  return "en";
}

function subscribeToLanguage(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(LANGUAGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(LANGUAGE_EVENT, callback);
  };
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const language = useSyncExternalStore(
    subscribeToLanguage,
    getLanguageSnapshot,
    getServerLanguageSnapshot
  );

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  // A signed-in account's preferred language follows it across devices.
  // Guests retain the existing per-browser localStorage behavior.
  useEffect(() => {
    let mounted = true;
    const applyPreference = (preferred: unknown) => {
      if (!mounted || (preferred !== "en" && preferred !== "ro")) return;
      fallbackLanguage = preferred;
      try { window.localStorage.setItem(STORAGE_KEY, preferred); } catch {}
      window.dispatchEvent(new Event(LANGUAGE_EVENT));
    };
    void supabase.auth.getUser().then(({ data }) => {
      applyPreference(data.user?.user_metadata?.preferred_language);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        applyPreference(session?.user?.user_metadata?.preferred_language);
      }
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);

  function setLanguage(next: Language) {
    fallbackLanguage = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The language still changes in this tab.
    }
    window.dispatchEvent(new Event(LANGUAGE_EVENT));
    // Persist only when the user explicitly changes the language.
    // Never call a Supabase method from an auth-state callback.
    void supabase.auth.getUser().then(({ data }) => {
      if (data.user) void supabase.auth.updateUser({ data: { preferred_language: next } });
    });
  }

  function t(key: TranslationKey) {
    return translations[language][key];
  }

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used inside LanguageProvider");
  return context;
}

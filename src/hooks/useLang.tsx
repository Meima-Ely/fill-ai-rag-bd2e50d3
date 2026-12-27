import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

// Langue de l'interface (français / arabe). Mémorisée dans le navigateur.
export type Lang = "fr" | "ar";

type LangState = { lang: Lang; setLang: (l: Lang) => void; toggle: () => void; dir: "ltr" | "rtl" };

const LangContext = createContext<LangState>({
  lang: "fr",
  setLang: () => {},
  toggle: () => {},
  dir: "ltr",
});

const KEY = "fillai-lang";

function readLang(): Lang {
  try {
    return localStorage.getItem(KEY) === "ar" ? "ar" : "fr";
  } catch {
    return "fr";
  }
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(readLang);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      /* stockage indisponible : la langue reste en mémoire */
    }
  }, [lang]);

  const value: LangState = {
    lang,
    setLang,
    toggle: () => setLang((l) => (l === "ar" ? "fr" : "ar")),
    dir: lang === "ar" ? "rtl" : "ltr",
  };
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}

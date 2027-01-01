'use client'

import { usePathname } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { WORDS, type Lang, type Words } from '@/lib/words'
import { rememberedLang, rememberLang, withoutLang } from '@/lib/words/remember'

type Language = { lang: Lang; words: Words; choose: (lang: Lang) => void }

const Context = createContext<Language>({ lang: 'en', words: WORDS.en, choose: () => {} })

/** Holds the language for every screen. Changing it changes the words in place, so open files stay open. */
export function LanguageProvider({ start, children }: { start: Lang; children: React.ReactNode }) {
  const [lang, setLang] = useState(start)
  useEffect(() => {
    const path = window.location.pathname
    if (withoutLang(path) !== path) {
      // Someone opened a /bn link. Keep Bangla, and go on at the usual address.
      rememberLang('bn')
      window.history.replaceState(null, '', withoutLang(path) + window.location.search + window.location.hash)
    } else {
      // Only the "no page here" screen needs this, since it has no Bangla copy of its own.
      const chosen = rememberedLang()
      if (chosen) setLang(chosen)
    }
  }, [])
  const choose = useCallback((next: Lang) => {
    rememberLang(next)
    setLang(next)
  }, [])
  const value = useMemo(() => ({ lang, words: WORDS[lang], choose }), [lang, choose])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export const useLanguage = () => useContext(Context)

/** Every word on screen comes from here. */
export const useWords = () => useContext(Context).words

/** The page's address without the language in front. */
export const usePath = () => withoutLang(usePathname())

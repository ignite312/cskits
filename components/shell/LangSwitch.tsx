'use client'

import { Icon } from '@/components/ui/Icon'
import { LANG_NAMES } from '@/lib/words'
import { useLanguage } from './Language'

/** One button that names the other language, in that language, so the people who need it can read it. */
export function LangSwitch() {
  const { lang, choose } = useLanguage()
  const other = lang === 'en' ? 'bn' : 'en'
  return (
    <button type="button" className="lang-switch" lang={other} onClick={() => choose(other)}>
      <Icon name="globe" size={22} />
      <span>{LANG_NAMES[other]}</span>
    </button>
  )
}

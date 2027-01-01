import { bn } from './bn'
import { en } from './en'

/** The same list as English, with any words in the places. A missing or extra line is a type error. */
export type Same<T> = T extends string
  ? string
  : T extends (...values: infer V) => string
    ? (...values: V) => string
    : { [K in keyof T]: Same<T[K]> }

export type Words = Same<typeof en>

export const WORDS = { en, bn } satisfies Record<string, Words>
export type Lang = keyof typeof WORDS

/** What each language calls itself. */
export const LANG_NAMES: Record<Lang, string> = { en: 'English', bn: 'বাংলা' }

export const isLang = (text: unknown): text is Lang => typeof text === 'string' && Object.hasOwn(WORDS, text)

type Messages = Words['said']

/** A message before it is put into words, so it can cross from a worker and change language on screen. */
export type Said = { [K in keyof Messages]: Messages[K] extends (...values: infer V) => string ? [K, ...V] : [K] }[keyof Messages]

export function tell(words: Words, [key, ...values]: Said): string {
  const message = words.said[key] as string | ((...values: unknown[]) => string)
  return typeof message === 'string' ? message : message(...values)
}

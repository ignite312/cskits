import { tell, WORDS, type Said } from './words'

/** An error that was written for the person using the page. It holds the message, not the words, so it can be shown in either language. */
export class Told extends Error {
  readonly said: Said
  constructor(...said: Said) {
    super(tell(WORDS.en, said))
    this.said = said
  }
}

const NOT_LOADED = /chunk|dynamically imported|module script|failed to fetch|load failed|networkerror/i

/** What to show when something goes wrong. Never the browser's own technical words. */
export function friendly(error: unknown): Said {
  if (error instanceof Told) return error.said
  const { name = '', message = '' } = (error ?? {}) as Error
  return [NOT_LOADED.test(`${name} ${message}`) ? 'notLoaded' : 'wentWrong']
}

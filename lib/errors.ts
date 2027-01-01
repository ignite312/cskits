/** An error whose words were written for the person using the page, so they can be shown as they are. */
export class Told extends Error {}

const NOT_LOADED = /chunk|dynamically imported|module script|failed to fetch|load failed|networkerror/i

/** What to show when something goes wrong. Never the browser's own technical words. */
export function friendly(error: unknown): string {
  if (error instanceof Told) return error.message
  const { name = '', message = '' } = (error ?? {}) as Error
  if (NOT_LOADED.test(`${name} ${message}`)) {
    return 'Part of this page could not be loaded. The site was just updated, or the connection dropped. Reload the page and try again.'
  }
  return 'Something went wrong with this file. Try again, or try another copy of it.'
}

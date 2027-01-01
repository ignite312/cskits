import { isLang, type Lang } from '.'

/**
 * The choice is kept in a cookie, not in local storage, because next.config.js has to see it:
 * with "lang=bn" it serves the Bangla copy of a page, so the first thing on screen is already in Bangla.
 */
export function rememberLang(lang: Lang) {
  document.cookie = `lang=${lang}; path=/; max-age=31536000; samesite=lax`
}

export function rememberedLang(): Lang | null {
  const value = /(?:^|;\s*)lang=([^;]*)/.exec(document.cookie)?.[1]
  return isLang(value) ? value : null
}

/** /bn/extract is /extract in Bangla. */
export const withoutLang = (path: string) => path.replace(/^\/bn(?=\/|$)/, '') || '/'

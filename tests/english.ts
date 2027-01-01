/** Names that stay in Latin letters in Bangla too. */
const SAME = /KagojKit|Safari|PDF|JPG|JPEG|PNG|WebP|HEIC|zip|KB|MB|px|A4|DPI|Shift|English/g
const FILES = /[\w-]+\.(pdf|jpg|png|webp|zip|txt)/g

const ownWords = (text: string) => text.replace(FILES, '').replace(SAME, '')

/** English words that were missed in a Bangla text. */
export const leftInEnglish = (text: string) => ownWords(text).match(/[a-z]{2,}/gi) ?? []

export const hasLatinDigits = (text: string) => /\d/.test(ownWords(text))

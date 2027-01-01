/** Names that stay in Latin letters in Bangla too, words on other apps' buttons, and a sample of English digits. */
const SAME = /CSKits|Safari|PDF|JPG|JPEG|PNG|WebP|HEIC|zip|KB|MB|px|A3|A4|DPI|Shift|English|Actual size|1 2 3|JavaScript|Java|Python|Kotlin|Rust|Go|Shell|Vim/g
const FILES = /[\w-]+\.(pdf|jpg|png|webp|zip|txt|cpp|py|json)/g

const ownWords = (text: string) => text.replace(FILES, '').replace(SAME, '')

/** English words that were missed in a Bangla text. */
export const leftInEnglish = (text: string) => ownWords(text).match(/[a-z]{2,}/gi) ?? []

export const hasLatinDigits = (text: string) => /\d/.test(ownWords(text))

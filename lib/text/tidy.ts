/** Bangla vowel signs. A letter carries one at most, but the reader sometimes sees two. */
const SIGN = '[\\u09be-\\u09cc]'

/** Mends what the reader gets wrong over and over in printed Bangla. Nothing else is guessed at. */
export function tidyText(text: string): string {
  return (
    text
      .normalize('NFC')
      // A short upright line after a Bangla word is the full stop.
      .replace(/([\u0980-\u09ff]) ?[|│]/g, '$1।')
      .replace(/([\u0980-\u09ff]) ।/g, '$1।')
      // An old sign for money looks just like the aa sign at the end of a word.
      .replace(/(?<=[\u0980-\u09ff])\u09f7/g, '\u09be')
      .replace(/\u09c7\u09be/g, '\u09cb')
      .replace(new RegExp(`(${SIGN})${SIGN}+`, 'g'), '$1')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  )
}

/** Lines on paper end where the paper does. This joins them again, and keeps the empty lines between paragraphs. */
export const joinLines = (text: string): string =>
  text
    .split(/\n\s*\n/)
    .map((part) => part.trim().replace(/(\p{L})-\n(?=\p{Ll})/gu, '$1').replace(/\s*\n\s*/g, ' '))
    .filter(Boolean)
    .join('\n\n')

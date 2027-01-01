import { Galada } from 'next/font/google'

/** Handwriting for typed signatures, in Bangla and Latin letters. Fetched only when a typed signature is shown. */
export const hand = Galada({ weight: '400', subsets: ['bengali', 'latin'], preload: false, display: 'swap' })

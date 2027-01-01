import type { Metadata, Viewport } from 'next'
import { Anek_Bangla } from 'next/font/google'
import { Site } from '@/components/shell/Site'
import { WORDS } from '@/lib/words'
import '@/styles/base.css'
import '@/styles/tools.css'

// Covers Latin and Bangla in one family, so both languages of the site look at home.
const anek = Anek_Bangla({ subsets: ['latin', 'bengali'], variable: '--font-anek', display: 'swap' })

// The title is in Site.tsx.
export const metadata: Metadata = { description: WORDS.en.site.about }

export const viewport: Viewport = { themeColor: '#0f5a4e' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <Site className={anek.variable}>{children}</Site>
}

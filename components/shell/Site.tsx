'use client'

import { useSelectedLayoutSegment } from 'next/navigation'
import { TOOLS } from '@/lib/tools'
import { HandoffProvider } from './Handoff'
import { Header } from './Header'
import { LanguageProvider, useLanguage, usePath } from './Language'

/** Everything around the page. The pages in app/bn start in Bangla, all others in English. */
export function Site({ className, children }: { className: string; children: React.ReactNode }) {
  const folder = useSelectedLayoutSegment()
  return (
    <LanguageProvider start={folder === 'bn' ? 'bn' : 'en'}>
      <Frame className={className}>{children}</Frame>
    </LanguageProvider>
  )
}

function Frame({ className, children }: { className: string; children: React.ReactNode }) {
  const { lang, words: w } = useLanguage()
  const path = usePath()
  const tool = Object.values(TOOLS).find((t) => t.href === path)
  return (
    <html lang={lang} className={className}>
      <body>
        {/* Written here and not in each page's metadata, so it changes together with the language. */}
        <title>{tool ? `${w.tools[tool.id].name} | KagojKit` : w.site.title}</title>
        <HandoffProvider>
          <Header />
          <main id="main">{children}</main>
        </HandoffProvider>
        <footer className="footer">
          <div className="wrap">
            <div className="footer-row">
              <p>{w.site.stays}</p>
              <p>{w.site.free}</p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  )
}

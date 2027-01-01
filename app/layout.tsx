import type { Metadata, Viewport } from 'next'
import { Anek_Bangla } from 'next/font/google'
import { HandoffProvider } from '@/components/shell/Handoff'
import { Header } from '@/components/shell/Header'
import '@/styles/base.css'
import '@/styles/tools.css'

// Covers Latin and Bangla in one family, so file names in either script look at home.
const anek = Anek_Bangla({ subsets: ['latin', 'bengali'], variable: '--font-anek', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'Snapleaf: PDF and photo tools that stay on your device', template: '%s | Snapleaf' },
  description: 'Extract, merge and shrink PDFs. Resize photos, make form photos and change backgrounds. See the result before you save. Files never leave your device.',
}

export const viewport: Viewport = { themeColor: '#0f5a4e' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={anek.variable}>
      <body>
        <HandoffProvider>
          <Header />
          <main id="main">{children}</main>
        </HandoffProvider>
        <footer className="footer">
          <div className="wrap">
            <div className="footer-row">
              <p>Your files stay on this device. Nothing is uploaded.</p>
              <p>Snapleaf, free and open</p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  )
}

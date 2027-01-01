import type { Metadata } from 'next'
import { PasswordTool } from '@/components/password/PasswordTool'
import { WORDS } from '@/lib/words'

export const metadata: Metadata = { description: WORDS.en.tools.password.about }

export default function Page() {
  return <PasswordTool />
}

'use client'

import { useState } from 'react'
import { useOpenTool } from '@/components/shell/Handoff'
import { DropCircle } from '@/components/ui/DropCircle'
import { useFocusWhen } from '@/components/ui/Feedback'
import { PageDrop } from '@/components/ui/PageDrop'
import { ACCEPT_BOTH, formatBytes, isPdfOrImage, plural } from '@/lib/files'
import { suggest } from '@/lib/tools'

/** Drop anything here and pick from the things that make sense for it. */
export function HomeDrop() {
  const [files, setFiles] = useState<File[]>([])
  const [skipped, setSkipped] = useState(0)
  const open = useOpenTool()
  const heading = useFocusWhen<HTMLHeadingElement>(files.length ? files : null)

  const add = (list: File[]) => {
    const usable = list.filter(isPdfOrImage)
    setSkipped(list.length - usable.length)
    setFiles(usable)
  }
  const total = files.reduce((sum, f) => sum + f.size, 0)

  return (
    <>
      <section className="hero">
        <div className="wrap hero-row">
          <div>
            <h1>Get your papers and photos ready to send</h1>
            <p>Drop in a PDF or a picture. KagojKit shows what you can do with it, and does it on your own device.</p>
          </div>
          <DropCircle title="Choose files" hint="PDFs or pictures. You can also drop or paste them." accept={ACCEPT_BOTH} onFiles={add} />
        </div>
      </section>
      <PageDrop onFiles={add}>Drop to add</PageDrop>
      {skipped > 0 && (
        <div className="wrap suggest">
          <p className="problem" role="alert">
            {plural(skipped, 'file is', 'files are')} not a PDF or a picture, so {skipped === 1 ? 'it was' : 'they were'} left out.
          </p>
        </div>
      )}
      {files.length > 0 && (
        <section className="wrap suggest">
          <h2 ref={heading} tabIndex={-1}>
            What would you like to do?
          </h2>
          <p className="help">
            {files.length === 1 ? files[0].name : plural(files.length, 'file')}, {formatBytes(total)}
          </p>
          <ul className="rows">
            {suggest(files).map((s) => (
              <li key={s.tool}>
                <button type="button" className="row-link" onClick={() => open(s.tool, files)}>
                  <strong>{s.title}</strong>
                  <span>{s.why}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

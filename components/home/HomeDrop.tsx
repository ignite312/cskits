'use client'

import { useState } from 'react'
import { useOpenTool } from '@/components/shell/Handoff'
import { DropCircle } from '@/components/ui/DropCircle'
import { useFocusWhen } from '@/components/ui/Feedback'
import { Act, Round } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { ACCEPT_BOTH, formatBytes, isPdfOrImage, plural } from '@/lib/files'
import { suggest, TOOLS } from '@/lib/tools'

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
            <h1>PDFs and photos, ready to send</h1>
            <p>Drop a file in and pick what it needs. Everything happens on your own device, and you see the result before you save it.</p>
          </div>
          <DropCircle title="Choose files" hint="PDFs or photos. You can also drop or paste them." accept={ACCEPT_BOTH} onFiles={add} />
        </div>
      </section>
      <PageDrop onFiles={add}>Drop to add</PageDrop>
      {skipped > 0 && (
        <div className="wrap suggest">
          <p className="problem" role="alert">
            {plural(skipped, 'file is', 'files are')} not a PDF or a photo, so {skipped === 1 ? 'it was' : 'they were'} left out.
          </p>
        </div>
      )}
      {files.length > 0 && (
        <section className="wrap suggest">
          <div className="suggest-head">
            <div>
              <h2 ref={heading} tabIndex={-1}>
                What does it need?
              </h2>
              <p className="help">
                {files.length === 1 ? files[0].name : plural(files.length, 'file')}, {formatBytes(total)}
              </p>
            </div>
            <Act icon="close" onClick={() => setFiles([])}>
              Put back
            </Act>
          </div>
          <ul className="tool-list across">
            {suggest(files).map((s) => (
              <li key={s.tool}>
                <button type="button" className="tool-link" onClick={() => open(s.tool, files)}>
                  <Round name={TOOLS[s.tool].icon} />
                  <span>
                    <strong>{s.title}</strong>
                    <small>{s.why}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

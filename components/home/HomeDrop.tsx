'use client'

import { useState } from 'react'
import { useOpenTool } from '@/components/shell/Handoff'
import { useWords } from '@/components/shell/Language'
import { DropCircle } from '@/components/ui/DropCircle'
import { useFocusWhen } from '@/components/ui/Feedback'
import { Act, Round } from '@/components/ui/Icon'
import { PageDrop } from '@/components/ui/PageDrop'
import { ACCEPT_BOTH, isPdfOrImage } from '@/lib/files'
import { suggest, TOOLS } from '@/lib/tools'

/** Drop anything here and pick from the things that make sense for it. */
export function HomeDrop() {
  const w = useWords()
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
            <h1>{w.home.title}</h1>
            <p>{w.home.lead}</p>
          </div>
          <DropCircle title={w.home.choose} hint={w.home.hint} accept={ACCEPT_BOTH} onFiles={add} />
        </div>
      </section>
      <PageDrop onFiles={add}>{w.ui.dropToAdd}</PageDrop>
      {skipped > 0 && (
        <div className="wrap suggest">
          <p className="problem" role="alert">
            {w.home.leftOut(skipped)}
          </p>
        </div>
      )}
      {files.length > 0 && (
        <section className="wrap suggest">
          <div className="suggest-head">
            <div>
              <h2 ref={heading} tabIndex={-1}>
                {w.home.question}
              </h2>
              <p className="help">
                {files.length === 1 ? files[0].name : w.ui.files(files.length)}, {w.bytes(total)}
              </p>
            </div>
            <Act icon="close" onClick={() => setFiles([])}>
              {w.home.putBack}
            </Act>
          </div>
          <ul className="tool-list across">
            {suggest(files).map((s) => (
              <li key={s.tool}>
                <button type="button" className="tool-link" onClick={() => open(s.tool, files)}>
                  <Round name={TOOLS[s.tool].icon} />
                  <span>
                    <strong>{w.offers[s.title]}</strong>
                    <small>{w.offers[s.why]}</small>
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

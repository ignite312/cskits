'use client'

import { useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { Act } from '@/components/ui/Icon'

export type Ready = { blob: Blob; fits: boolean; url: string; width: number; height: number }

/** The real file that will be saved, drawn from its own bytes. */
export function Finished({ ready, stale, clear }: { ready: Ready | null; stale: boolean; clear: boolean }) {
  const w = useWords()
  const [actual, setActual] = useState(false)
  return (
    <div className={stale ? 'finished stale' : 'finished'}>
      <div className={actual ? 'finished-frame actual' : 'finished-frame'}>
        {ready ? (
          // A made file, not a site picture, so next/image has nothing to add.
          <img
            src={ready.url}
            alt={w.photo.finished}
            className={clear ? 'checks' : undefined}
            style={actual ? { width: ready.width } : { aspectRatio: `${ready.width} / ${ready.height}`, width: `min(100%, calc(var(--stage-tall) * ${ready.width / ready.height}))` }}
          />
        ) : (
          <p className="help" role="status">
            {w.photo.gettingPreview}
          </p>
        )}
      </div>
      <div className="acts centre">
        <Act icon={actual ? 'zoomOut' : 'zoomIn'} onClick={() => setActual(!actual)}>
          {actual ? w.ui.fitScreen : w.photo.realSize}
        </Act>
      </div>
    </div>
  )
}

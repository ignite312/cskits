'use client'

import { useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { FileAct } from '@/components/ui/DropCircle'
import { Act } from '@/components/ui/Icon'
import { PageViewer } from '@/components/ui/PageViewer'
import { TabPanel, Tabs } from '@/components/ui/Tabs'
import { ACCEPT_IMAGE } from '@/lib/files'
import { WHOLE } from '@/lib/image/corners'
import { Corners } from './Corners'
import type { Pages } from './usePages'

export type View = 'result' | 'edges'

/** The chosen photo as a finished page, or with its corners to move. */
export function PhotoPage({ work, view, onView, children }: { work: Pages; view: View; onView: (view: View) => void; children?: React.ReactNode }) {
  const w = useWords()
  const words = w.scan
  const { pages, at, scans } = work
  const page = work.page!
  const [big, setBig] = useState(false)
  const seen = scans.seen.get(page.id)
  const title = w.ui.pageOf(at + 1, pages.length)
  const step = (by: number) => work.choose(pages[Math.min(pages.length - 1, Math.max(0, at + by))].id)

  return (
    <section className="preview-side" aria-label={w.ui.preview}>
      <Tabs
        id="scan"
        label={w.ui.preview}
        value={view}
        onChange={onView}
        tabs={[
          { value: 'result', label: words.result, icon: 'eye' },
          { value: 'edges', label: words.edges, icon: 'corners' },
        ]}
      />
      <TabPanel id="scan" value="result" open={view === 'result'}>
        <div className={scans.isStale(page) ? 'preview stale' : 'preview'}>
          <div className="preview-frame result-frame">{seen?.url && <img src={seen.url} alt={title} />}</div>
        </div>
      </TabPanel>
      <TabPanel id="scan" value="edges" open={view === 'edges'}>
        {view === 'edges' && (
          <div className="corners-frame">
            <Corners key={page.id} file={page.file} corners={page.corners} onStart={work.mark} onMove={work.moveCorners} />
          </div>
        )}
      </TabPanel>
      <div className="acts centre">
        {pages.length > 1 && (
          <>
            <Act icon="back" disabled={at === 0} onClick={() => step(-1)}>
              {w.ui.previous}
            </Act>
            <p role="status">{title}</p>
            <Act icon="next" disabled={at === pages.length - 1} onClick={() => step(1)}>
              {w.ui.next}
            </Act>
          </>
        )}
        {view === 'result' ? (
          <>
            <Act icon="left" onClick={() => work.turn('left')}>
              {w.ui.turnLeft}
            </Act>
            <Act icon="right" onClick={() => work.turn('right')}>
              {w.ui.turnRight}
            </Act>
            {seen?.file && (
              <Act icon="zoomIn" onClick={() => setBig(true)}>
                {w.compress.fullScreen}
              </Act>
            )}
            {children}
          </>
        ) : (
          <>
            <Act icon="all" onClick={() => work.setCorners(WHOLE)}>
              {words.whole}
            </Act>
            {page.found && (
              <Act icon="reset" onClick={() => work.setCorners(page.found!)}>
                {words.findAgain}
              </Act>
            )}
          </>
        )}
        <Act icon="trash" red onClick={work.remove}>
          {w.ui.remove}
        </Act>
        <Act icon="undo" disabled={!work.canUndo} onClick={work.undo}>
          {w.ui.undo}
        </Act>
      </div>
      {view === 'edges' ? <p className="help">{words.edgesHelp}</p> : !page.found && page.corners === WHOLE && <p className="help">{words.notFound}</p>}

      {big && seen?.file && <PageViewer file={seen.file} page={1} title={title} onClose={() => setBig(false)} onStep={pages.length > 1 ? step : undefined} place={[at + 1, pages.length]} />}
    </section>
  )
}

/** Only phones and tablets get this, because there it opens the camera. */
export function CameraAct({ onFiles }: { onFiles: (files: File[]) => void }) {
  const { scan } = useWords()
  return (
    <span className="touch-only">
      <FileAct icon="camera" accept="image/*" multiple={false} camera onFiles={onFiles}>
        {scan.camera}
      </FileAct>
    </span>
  )
}

export function AddPhotos({ onFiles }: { onFiles: (files: File[]) => void }) {
  const { scan } = useWords()
  return (
    <div className="acts">
      <FileAct accept={ACCEPT_IMAGE} onFiles={onFiles}>
        {scan.addPhotos}
      </FileAct>
      <CameraAct onFiles={onFiles} />
    </div>
  )
}

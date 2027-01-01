'use client'

import { forwardRef, useRef, useState } from 'react'
import { useWords } from '@/components/shell/Language'
import { Act, Icon, type IconName } from './Icon'

type Props = {
  title: string
  hint: string
  accept: string
  multiple?: boolean
  /** Files are being opened right now. */
  busy?: boolean
  onFiles: (files: File[]) => void
}

/** The one big shape on the page: press it or drop files on it. */
export function DropCircle({ title, hint, accept, multiple = true, busy, onFiles }: Props) {
  const w = useWords()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <>
      <button
        type="button"
        className={over ? 'drop over' : 'drop'}
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOver(false)
          const files = [...e.dataTransfer.files]
          if (files.length) onFiles(files)
        }}
      >
        <Icon name={busy ? 'file' : 'add'} size={44} />
        <strong role={busy ? 'status' : undefined}>{busy ? w.ui.opening : title}</strong>
        {!busy && <small>{hint}</small>}
      </button>
      <FileInput ref={input} accept={accept} multiple={multiple} label={title} onFiles={onFiles} />
    </>
  )
}

export const FileInput = forwardRef<HTMLInputElement, { accept: string; multiple?: boolean; camera?: boolean; label: string; onFiles: (files: File[]) => void }>(
  function FileInput({ accept, multiple, camera, label, onFiles }, ref) {
    return (
      <input
        ref={ref}
        type="file"
        className="hidden"
        tabIndex={-1}
        // The visible button does this job, so screen readers should not meet it twice.
        aria-hidden="true"
        aria-label={label}
        accept={accept}
        multiple={multiple}
        capture={camera ? 'environment' : undefined}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          // Clear it, so choosing the same file again still counts as a change.
          e.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
    )
  }
)

type FileActProps = {
  children: string
  icon?: IconName
  accept: string
  multiple?: boolean
  /** Opens a phone's camera instead of its photos. */
  camera?: boolean
  onFiles: (files: File[]) => void
}

/** A toolbar button that opens the file chooser. */
export function FileAct({ children, icon = 'add', accept, multiple = true, camera, onFiles }: FileActProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Act icon={icon} onClick={() => input.current?.click()}>
        {children}
      </Act>
      <FileInput ref={input} accept={accept} multiple={multiple} camera={camera} label={children} onFiles={onFiles} />
    </>
  )
}

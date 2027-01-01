'use client'

import { forwardRef, useRef, useState } from 'react'

type Props = {
  title: string
  hint: string
  accept: string
  multiple?: boolean
  onFiles: (files: File[]) => void
}

/** The one big shape on the page: press it or drop files on it. */
export function DropCircle({ title, hint, accept, multiple = true, onFiles }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <>
      <button
        type="button"
        className={over ? 'drop over' : 'drop'}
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
        <strong>{title}</strong>
        <small>{hint}</small>
      </button>
      <FileInput ref={input} accept={accept} multiple={multiple} label={title} onFiles={onFiles} />
    </>
  )
}

export const FileInput = forwardRef<HTMLInputElement, { accept: string; multiple?: boolean; label: string; onFiles: (files: File[]) => void }>(
  function FileInput({ accept, multiple, label, onFiles }, ref) {
    return (
      <input
        ref={ref}
        type="file"
        className="hidden"
        tabIndex={-1}
        aria-label={label}
        accept={accept}
        multiple={multiple}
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

/** A text link that opens the file chooser. */
export function FileLink({ children, accept, multiple = true, onFiles }: { children: string; accept: string; multiple?: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className="link" onClick={() => input.current?.click()}>
        {children}
      </button>
      <FileInput ref={input} accept={accept} multiple={multiple} label={children} onFiles={onFiles} />
    </>
  )
}

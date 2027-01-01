import { useEffect, useRef } from 'react'

/** Opens a dialog when it appears, and gives the focus back to whatever opened it when it goes. */
export function useDialog() {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = ref.current!
    const opener = document.activeElement as HTMLElement | null
    element.showModal?.()
    return () => {
      element.close?.()
      opener?.focus?.({ preventScroll: true })
    }
  }, [])
  return ref
}

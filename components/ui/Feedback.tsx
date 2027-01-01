'use client'

import { useEffect, useRef } from 'react'

export function Progress({ label, value }: { label: string; value: number }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div className="progress">
      <p role="status">{label}</p>
      <div className="progress-line" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <i style={{ transform: `scaleX(${percent / 100})` }} />
        <b style={{ left: `${percent}%` }} />
      </div>
    </div>
  )
}

export function Problem({ children }: { children: React.ReactNode }) {
  if (!children) return null
  return (
    <p className="problem" role="alert">
      {children}
    </p>
  )
}

/** Moves focus to what just appeared, so keyboard and screen reader users are not left behind. */
export function useFocusWhen<T extends HTMLElement>(ready: unknown) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!ready) return
    ref.current?.focus({ preventScroll: true })
    ref.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  }, [ready])
  return ref
}

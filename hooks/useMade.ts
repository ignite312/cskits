import { useEffect, useRef, useState } from 'react'
import { friendly } from '@/lib/errors'
import type { Said } from '@/lib/words'

/**
 * Makes something again shortly after `key` changes, and keeps the last one on screen meanwhile.
 * Only the newest request counts, and two never run at once.
 */
export function useMade<T>(key: string | null, make: () => Promise<T>, wait = 250) {
  const [state, setState] = useState<{ key: string; value?: T; problem?: Said } | null>(null)
  const maker = useRef(make)
  maker.current = make
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    if (key === null) return setState(null)
    let gone = false
    const timer = setTimeout(() => {
      queue.current = queue.current.then(async () => {
        if (gone) return
        try {
          const value = await maker.current()
          if (!gone) setState({ key, value })
        } catch (error) {
          if (!gone) setState({ key, problem: friendly(error) })
        }
      })
    }, wait)
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [key, wait])

  return { value: state?.value, problem: state?.key === key ? state?.problem : undefined, stale: key !== null && state?.key !== key }
}

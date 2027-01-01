'use client'

import { useWords } from '@/components/shell/Language'

export function Promise() {
  const { home } = useWords()
  return (
    <section className="promise">
      <div className="wrap">
        <h2>{home.promise}</h2>
        <div>
          <p>{home.promiseWhy}</p>
          <p>{home.promiseHow}</p>
        </div>
      </div>
    </section>
  )
}

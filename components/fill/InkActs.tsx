import { useWords } from '@/components/shell/Language'
import { Act } from '@/components/ui/Icon'

export const BLACK = '#111111'
export const BLUE = '#1c3f94'

/** The two colours forms are filled in with. */
export function InkActs({ value, onChange }: { value: string; onChange: (colour: string) => void }) {
  const w = useWords()
  return (
    <>
      <Act icon="ink" className="ink-act" style={{ '--inked': BLACK } as React.CSSProperties} aria-pressed={value === BLACK} onClick={() => onChange(BLACK)}>
        {w.stamp.black}
      </Act>
      <Act icon="ink" className="ink-act" style={{ '--inked': BLUE } as React.CSSProperties} aria-pressed={value === BLUE} onClick={() => onChange(BLUE)}>
        {w.background.blue}
      </Act>
    </>
  )
}

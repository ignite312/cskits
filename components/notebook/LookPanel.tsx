'use client'

import { useWords } from '@/components/shell/Language'
import { Choices } from '@/components/ui/Choices'
import { SIZES, type Look, type Notebook } from '@/lib/notebook/model'

type Props = {
  book: Notebook
  limit: string
  onLook: (change: Partial<Look>) => void
  onMembers: (members: string) => void
  onLimit: (limit: string) => void
}

/** How the pages look. All of it is set well from the start, so this can be left alone. */
export function LookPanel({ book, limit, onLook, onMembers, onLimit }: Props) {
  const w = useWords()
  const t = w.notebook
  const { look } = book
  const tick = (key: 'numbers' | 'contents' | 'cover', label: string) => (
    <label className="choice">
      <input type="checkbox" checked={look[key]} onChange={(e) => onLook({ [key]: e.target.checked })} />
      <span className="dot" />
      <span className="choice-text">
        <strong>{label}</strong>
      </span>
    </label>
  )
  return (
    <div className="stack">
      <div>
        <h3 id="columns-name">{t.columns}</h3>
        <div className="chips after" role="group" aria-labelledby="columns-name">
          {[1, 2, 3, 4].map((columns) => (
            <button key={columns} type="button" className="chip" aria-pressed={look.columns === columns} onClick={() => onLook({ columns })}>
              {w.digits(columns)}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>
          {t.size}: <strong>{t.pointSize(look.size)}</strong>
        </span>
        <input className="range" type="range" min={SIZES.min} max={SIZES.max} step={SIZES.step} value={look.size} aria-valuetext={t.pointSize(look.size)} onChange={(e) => onLook({ size: Number(e.target.value) })} />
      </label>
      <label className="field">
        <span>{t.limit}</span>
        <input className="input" inputMode="numeric" autoComplete="off" placeholder={w.photo.noLimit} value={limit} aria-describedby="limit-help" onChange={(e) => onLimit(e.target.value)} />
      </label>
      <p id="limit-help" className="help after">
        {t.limitHint}
      </p>
      <Choices
        legend={t.ink}
        inline
        value={look.color ? 'colour' : 'black'}
        onChange={(value) => onLook({ color: value === 'colour' })}
        options={[
          { value: 'colour', label: t.colour },
          { value: 'black', label: t.black },
        ]}
      />
      <Choices
        legend={t.paper}
        inline
        value={look.paper}
        onChange={(paper) => onLook({ paper })}
        options={[
          { value: 'a4', label: 'A4' },
          { value: 'letter', label: t.letter },
        ]}
      />
      <Choices
        legend={t.direction}
        inline
        value={look.wide ? 'wide' : 'tall'}
        onChange={(value) => onLook({ wide: value === 'wide' })}
        options={[
          { value: 'wide', label: t.wide },
          { value: 'tall', label: t.tall },
        ]}
      />
      <Choices
        legend={t.spacing}
        inline
        value={look.spacing <= 1.02 ? 'tight' : look.spacing < 1.15 ? 'normal' : 'airy'}
        onChange={(value) => onLook({ spacing: { tight: 1, normal: 1.08, airy: 1.2 }[value] })}
        options={[
          { value: 'tight', label: t.tight },
          { value: 'normal', label: t.normal },
          { value: 'airy', label: t.airy },
        ]}
      />
      <fieldset className="choices">
        <legend>{t.also}</legend>
        {tick('contents', t.contents)}
        {tick('numbers', t.numbers)}
        {tick('cover', t.cover)}
      </fieldset>
      {look.cover && (
        <label className="field">
          <span>{t.members}</span>
          <textarea className="input" rows={3} placeholder={t.membersHint} value={book.members} onChange={(e) => onMembers(e.target.value)} />
        </label>
      )}
    </div>
  )
}

'use client'

import { useId } from 'react'

export type Option<T extends string> = { value: T; label: string; note?: string }

type Props<T extends string> = {
  legend: string
  options: Option<T>[]
  value: T
  inline?: boolean
  onChange: (value: T) => void
}

export function Choices<T extends string>({ legend, options, value, inline, onChange }: Props<T>) {
  const name = useId()
  return (
    <fieldset className={inline ? 'choices inline' : 'choices'}>
      <legend>{legend}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value} className="choice">
            <input type="radio" name={name} value={option.value} checked={option.value === value} onChange={() => onChange(option.value)} />
            <span className="dot" />
            <span className="choice-text">
              <strong>{option.label}</strong>
              {option.note && <small>{option.note}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

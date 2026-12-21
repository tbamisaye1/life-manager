import { useState } from 'react'
import { X } from 'lucide-react'
import { Input, Label } from '../ui'

const shortDay = (day) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

/** End date + skipped dates for a repeating task. */
export function RepeatLimits({ until, exclude, onChange }) {
  const [day, setDay] = useState('')
  const add = () => {
    if (day && !exclude.includes(day)) onChange({ exclude: [...exclude, day].sort() })
    setDay('')
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Ends on (optional)</Label>
          <Input type="date" value={until} onChange={(e) => onChange({ until: e.target.value })} />
        </div>
        <div>
          <Label>Skip a date</Label>
          <div className="flex gap-1.5">
            <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
            <button
              type="button"
              onClick={add}
              disabled={!day}
              className="rounded-lg bg-zinc-100 px-3 text-sm font-medium text-zinc-700 disabled:opacity-40"
            >
              Add
            </button>
          </div>
        </div>
      </div>
      {exclude.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {exclude.map((d) => (
            <button
              key={d}
              type="button"
              aria-label={`Stop skipping ${shortDay(d)}`}
              onClick={() => onChange({ exclude: exclude.filter((x) => x !== d) })}
              className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-xs text-zinc-600"
            >
              {shortDay(d)} <X className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

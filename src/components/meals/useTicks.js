import { useState } from 'react'

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) || {} } catch { return {} } }

/** Prep and cooking ticks, kept on this device. They never count as eating. */
export function useTicks(id) {
  const key = `lm.meals.ticks.${id}`
  const [ticks, setTicks] = useState(() => read(key))
  const save = (next) => {
    setTicks(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* private mode: ticks last until you leave */ }
  }
  return { ticks, toggle: (name) => save({ ...ticks, [name]: !ticks[name] }), clear: () => save({}) }
}

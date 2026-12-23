import { useState } from 'react'
import { Button, Input, Label, Modal, Select, Textarea } from '../ui'
import { tasks } from '../../hooks/resources'

/** Create a repeating order with all its items in one go. Mounted only while open. */
export function NewSetModal({ onClose }) {
  const [name, setName] = useState('')
  const [weeks, setWeeks] = useState(4)
  const [due, setDue] = useState('')
  const [items, setItems] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const create = tasks.useCreate()

  const submit = async (e) => {
    e.preventDefault()
    if (!name.trim() || saving) return
    setSaving(true)
    try {
      const set = await create.mutateAsync({
        title: name.trim(), due_date: due || null, is_shopping: 1, emoji: '🔁', recurrence: 'weekly', repeat_every: Number(weeks),
      })
      for (const title of items.split('\n').map((l) => l.trim()).filter(Boolean)) {
        await create.mutateAsync({ title, parent_id: set.id })
      }
      onClose()
    } catch {
      setError('Something didn\'t save. Close this and check the set before trying again.')
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="New repeat order"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={!name.trim() || saving}>{saving ? 'Saving…' : 'Save order'}</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <Label htmlFor="set-name">Name</Label>
          <Input id="set-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Walgreens skincare" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="set-weeks">Repeats</Label>
            <Select id="set-weeks" value={weeks} onChange={(e) => setWeeks(e.target.value)}>
              {[1, 2, 3, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n === 1 ? 'Every week' : `Every ${n} weeks`}</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="set-due">Next order</Label>
            <Input id="set-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
        </div>
        <div>
          <Label htmlFor="set-items">Items, one per line</Label>
          <Textarea id="set-items" rows={6} value={items} onChange={(e) => setItems(e.target.value)} placeholder={'Cleanser\nMoisturiser\nSunscreen'} />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  )
}

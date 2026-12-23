import { useState } from 'react'
import { CheckSquare, Calendar, StickyNote, ShoppingCart } from 'lucide-react'
import { Modal, Button, Input, Select, Label } from '../ui'
import { DueField } from '../tasks/DueField'
import { cn } from '../../lib/cn'
import { tasks, events, notes, projects as projectsResource } from '../../hooks/resources'

const TYPES = [
  { key: 'task', label: 'Task', icon: CheckSquare },
  { key: 'shopping', label: 'Buy', icon: ShoppingCart },
  { key: 'event', label: 'Event', icon: Calendar },
  { key: 'note', label: 'Note', icon: StickyNote },
]

// One capture box for tasks/events/notes — create in one place, it lands in the
// right list/calendar automatically (related-query invalidation does the sync).
export function QuickAdd({ open, onClose }) {
  const [type, setType] = useState('task')
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [projectId, setProjectId] = useState('')
  const [isHomework, setIsHomework] = useState(false)
  const [isExam, setIsExam] = useState(false)

  const { data: projectList = [] } = projectsResource.useList()
  const createTask = tasks.useCreate()
  const createEvent = events.useCreate()
  const createNote = notes.useCreate()

  const reset = () => { setTitle(''); setDate(''); setProjectId(''); setType('task'); setIsHomework(false); setIsExam(false) }
  const close = () => { reset(); onClose() }

  const submit = async (e) => {
    e.preventDefault()
    if (!title.trim()) return
    if (type === 'task') {
      await createTask.mutateAsync({
        title,
        due_date: date || null,
        project_id: projectId || null,
        is_homework: isHomework ? 1 : 0,
        is_exam: isExam ? 1 : 0,
        emoji: isExam ? '📝' : isHomework ? '📚' : undefined,
      })
    } else if (type === 'shopping') {
      await createTask.mutateAsync({ title, due_date: date || null, project_id: projectId || null, is_shopping: 1 })
    } else if (type === 'event') {
      await createEvent.mutateAsync({ title, start: date || new Date().toISOString().slice(0, 10), all_day: !date.includes('T'), project_id: projectId || null })
    } else {
      await createNote.mutateAsync({ title, body: '' })
    }
    close()
  }

  const pending = createTask.isPending || createEvent.isPending || createNote.isPending

  return (
    <Modal
      open={open}
      onClose={close}
      title="Quick add"
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={!title.trim() || pending}>
            {pending ? 'Adding…' : 'Add'}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="flex gap-1.5">
          {TYPES.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setType(t.key)}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-ring',
                type === t.key ? 'border-accent-500 bg-accent-50 text-accent-700' : 'border-zinc-200 text-zinc-500 hover:bg-zinc-50',
              )}
            >
              <t.icon className="h-4 w-4" /> {t.label}
            </button>
          ))}
        </div>

        <div>
          <Label>Title</Label>
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={type === 'shopping' ? 'What do you need to buy?' : `New ${type}…`} />
        </div>

        {type === 'task' && (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5">
              <input
                type="checkbox"
                checked={isHomework}
                onChange={(e) => setIsHomework(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
              />
              <div className="leading-tight">
                <p className="text-sm font-medium text-zinc-800">Homework</p>
                <p className="text-xs text-zinc-500">Pin to HW Tonight / This Week</p>
              </div>
            </label>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5">
              <input
                type="checkbox"
                checked={isExam}
                onChange={(e) => setIsExam(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 text-rose-600 focus:ring-rose-500"
              />
              <div className="leading-tight">
                <p className="text-sm font-medium text-zinc-800">Exam</p>
                <p className="text-xs text-zinc-500">Pin to the Exams tab</p>
              </div>
            </label>
          </div>
        )}

        {type !== 'note' && (
          <div className="grid grid-cols-2 gap-3">
            {type === 'task' || type === 'shopping' ? (
              <DueField
                value={date}
                onChange={setDate}
                label={type === 'shopping' ? 'Buy by (leave empty for wishlist)' : 'Due'}
                className="col-span-2 sm:col-span-1"
              />
            ) : (
              <div>
                <Label>When</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            )}
            <div>
              <Label>Project</Label>
              <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">None</option>
                {projectList.map((p) => (
                  <option key={p.id} value={p.id}>{p.emoji} {p.short_code || p.name}</option>
                ))}
              </Select>
            </div>
          </div>
        )}
      </form>
    </Modal>
  )
}

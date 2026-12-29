import { useLayoutEffect, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Modal, Button, Input, Select, Label } from '../ui'
import { NestedPagesPanel } from '../pages/NestedPagesPanel'
import { DueField } from './DueField'
import { RepeatLimits } from './RepeatLimits'
import { SubtasksEditor } from './SubtasksEditor'
import { tasks, projects as projectsResource } from '../../hooks/resources'
import { cn } from '../../lib/cn'
import {
  DOW_LABEL,
  RECURRENCE_FREQUENCIES,
  parseRecurrence,
  serializeRecurrence,
} from '../../lib/taskRecurrence'

const PRIORITIES = ['low', 'normal', 'high', 'urgent']
const UNITS = { daily: 'day(s)', weekly: 'week(s)', monthly: 'month(s)', yearly: 'year(s)' }
const WD = DOW_LABEL.map((l, v) => ({ v, l: l[0] }))

function initDraft(task) {
  const { frequency, weekdays, interval, until, exclude } = parseRecurrence(task?.recurrence)
  return {
    ...task,
    recurrenceFreq: frequency || 'single',
    weekdays: weekdays || [],
    interval: interval || 1,
    until: until || '',
    exclude: exclude || [],
  }
}

/** Notes field that grows with the checklist instead of trapping it in 80px. */
function NotesEditor({ value, onChange, placeholder }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    const next = Math.min(Math.max(el.scrollHeight, 220), Math.floor(window.innerHeight * 0.55))
    el.style.height = `${next}px`
  }, [value])

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      spellCheck={false}
      className={cn(
        'w-full resize-y rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-3',
        'font-mono text-[13px] leading-relaxed text-zinc-800 placeholder:text-zinc-400',
        'focus-ring focus:border-accent-500 focus:bg-white',
        'min-h-[14rem] overflow-y-auto whitespace-pre-wrap',
      )}
    />
  )
}

/**
 * View + edit a single task. The parent passes `key={task?.id}` so this
 * remounts per task and initializes its draft cleanly — no sync effect needed.
 */
export function TaskDetailModal({ task, open, onClose }) {
  const [draft, setDraft] = useState(() => initDraft(task))
  const { data: projectList = [] } = projectsResource.useList()
  const { data: allTasks = [] } = tasks.useList()
  const update = tasks.useUpdate()
  const remove = tasks.useRemove()

  if (!task) return null

  const isSubtask = !!task.parent_id
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const daily = !!Number(draft.is_daily)
  const showDays = daily || (draft.recurrenceFreq && draft.recurrenceFreq !== 'single')

  const save = async () => {
    await update.mutateAsync({
      id: task.id,
      title: draft.title,
      due_date: draft.due_date || null,
      priority: draft.priority,
      recurrence: isSubtask
        ? task.recurrence
        : serializeRecurrence({
            frequency: daily ? 'daily' : draft.recurrenceFreq,
            weekdays: showDays ? draft.weekdays : null,
            interval: daily ? 1 : draft.interval,
            until: draft.until,
            exclude: draft.exclude,
          }),
      project_id: draft.project_id || null,
      notes: draft.notes || '',
      is_homework: isSubtask ? 0 : draft.is_homework ? 1 : 0,
      is_exam: isSubtask ? 0 : draft.is_exam ? 1 : 0,
      is_shopping: isSubtask ? 0 : draft.is_shopping ? 1 : 0,
      is_daily: isSubtask || !daily ? 0 : 1,
    })
    onClose()
  }

  const del = async () => {
    await remove.mutateAsync(task.id)
    onClose()
  }
  const homework = !!(Number(draft.is_homework) === 1 || draft.is_homework === true)
  const exam = !!(Number(draft.is_exam) === 1 || draft.is_exam === true)
  const parentTask = isSubtask ? allTasks.find((t) => t.id === task.parent_id) : null

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isSubtask ? 'Subtask' : 'Task'}
      className="max-w-2xl"
      bodyClassName="max-h-[min(78vh,44rem)]"
      footer={
        <>
          <Button variant="danger" onClick={del} className="mr-auto">
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {parentTask && (
          <p className="rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-500">
            Part of <span className="font-medium text-zinc-700">{parentTask.title}</span>
          </p>
        )}

        <div>
          <Label>Title</Label>
          <Input value={draft.title || ''} onChange={(e) => set({ title: e.target.value })} />
        </div>

        {!isSubtask && (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5">
              <input
                type="checkbox"
                checked={homework}
                onChange={(e) => set({ is_homework: e.target.checked ? 1 : 0 })}
                className="h-4 w-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
              />
              <div className="leading-tight">
                <p className="text-sm font-medium text-zinc-800">Homework</p>
                <p className="text-xs text-zinc-500">HW Tonight / This Week</p>
              </div>
            </label>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5">
              <input
                type="checkbox"
                checked={exam}
                onChange={(e) => set({ is_exam: e.target.checked ? 1 : 0 })}
                className="h-4 w-4 rounded border-zinc-300 text-rose-600 focus:ring-rose-500"
              />
              <div className="leading-tight">
                <p className="text-sm font-medium text-zinc-800">Exam</p>
                <p className="text-xs text-zinc-500">Shows on the Exams tab</p>
              </div>
            </label>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5">
              <input
                type="checkbox"
                checked={!!Number(draft.is_shopping)}
                onChange={(e) => set({ is_shopping: e.target.checked ? 1 : 0 })}
                className="h-4 w-4 rounded border-zinc-300 text-teal-600 focus:ring-teal-500"
              />
              <div className="leading-tight">
                <p className="text-sm font-medium text-zinc-800">Shopping</p>
                <p className="text-xs text-zinc-500">Shows on the Shopping page</p>
              </div>
            </label>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5">
              <input
                type="checkbox"
                checked={daily}
                onChange={(e) => set({ is_daily: e.target.checked ? 1 : 0 })}
                className="h-4 w-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
              />
              <div className="leading-tight">
                <p className="text-sm font-medium text-zinc-800">Daily</p>
                <p className="text-xs text-zinc-500">Starts again every day, never overdue</p>
              </div>
            </label>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <DueField
            value={draft.due_date}
            onChange={(due_date) => set({ due_date })}
            className="col-span-2 sm:col-span-1"
          />
          <div>
            <Label>Project</Label>
            <Select value={draft.project_id || ''} onChange={(e) => set({ project_id: e.target.value })}>
              <option value="">None</option>
              {projectList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.emoji} {p.short_code || p.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {!isSubtask && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Priority</Label>
              <Select value={draft.priority || 'normal'} onChange={(e) => set({ priority: e.target.value })}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p[0].toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </Select>
            </div>
            {!daily && <div>
              <Label>Repeats</Label>
              <Select
                value={draft.recurrenceFreq || 'single'}
                onChange={(e) =>
                  set({
                    recurrenceFreq: e.target.value,
                    weekdays: e.target.value === 'single' ? [] : draft.weekdays,
                  })
                }
              >
                {RECURRENCE_FREQUENCIES.map((r) => (
                  <option key={r} value={r}>
                    {r === 'single' ? 'Does not repeat' : r[0].toUpperCase() + r.slice(1)}
                  </option>
                ))}
              </Select>
            </div>}
          </div>
        )}

        {isSubtask && (
          <div>
            <Label>Priority</Label>
            <Select value={draft.priority || 'normal'} onChange={(e) => set({ priority: e.target.value })}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p[0].toUpperCase() + p.slice(1)}
                </option>
              ))}
            </Select>
          </div>
        )}

        {showDays && !daily && !isSubtask && draft.weekdays.length === 0 && (
          <div>
            <Label htmlFor="repeat-every">Repeat every</Label>
            <div className="flex items-center gap-2">
              <Input
                id="repeat-every"
                type="number"
                min={1}
                max={52}
                value={draft.interval}
                onChange={(e) => set({ interval: e.target.value })}
                className="w-20"
              />
              <span className="text-sm text-zinc-500">{UNITS[draft.recurrenceFreq]}</span>
            </div>
          </div>
        )}

        {showDays && !isSubtask && (
          <div>
            <Label>On these days (optional)</Label>
            <p className="mb-2 text-[11px] text-zinc-400">
              Leave empty for every day / every week. Pick days for Mon/Fri/Sat/Sun style repeats.
            </p>
            <div className="flex gap-1.5">
              {WD.map((d) => {
                const on = draft.weekdays.includes(d.v)
                return (
                  <button
                    key={d.v}
                    type="button"
                    onClick={() =>
                      set({
                        weekdays: on
                          ? draft.weekdays.filter((x) => x !== d.v)
                          : [...draft.weekdays, d.v].sort((a, b) => a - b),
                      })
                    }
                    className={cn(
                      'h-8 w-8 rounded-full text-sm font-semibold',
                      on ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-600',
                    )}
                  >
                    {d.l}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {showDays && !isSubtask && (
          <RepeatLimits until={draft.until} exclude={draft.exclude} onChange={set} />
        )}

        {!isSubtask && task.id && <SubtasksEditor parentId={task.id} allTasks={allTasks} daily={daily} />}

        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <Label className="mb-0">Notes / checklist</Label>
            <span className="text-[11px] text-zinc-400">Scrolls only if taller than half the screen</span>
          </div>
          <NotesEditor
            value={draft.notes || ''}
            onChange={(e) => set({ notes: e.target.value })}
            placeholder="GOAL, DO THIS, DONE WHEN…"
          />
        </div>

        {task.id && <NestedPagesPanel hostType="task" hostId={task.id} hostLabel={draft.title} />}
      </div>
    </Modal>
  )
}

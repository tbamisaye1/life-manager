import { useState } from 'react'
import { Repeat, BookOpen, GraduationCap, ShoppingCart } from 'lucide-react'
import { Checkbox } from '../ui/Checkbox'
import { DeadlineBadge } from '../ui/DeadlineBadge'
import { ProjectTag } from '../ui/ProjectTag'
import { cn } from '../../lib/cn'
import { formatRecurrenceLabel } from '../../lib/taskRecurrence'
import { isShopping, subtaskProgress, subtasksOf } from '../../lib/taskFilters'
import { SubtaskExpandButton, SubtaskProgressChip } from './SubtasksEditor'

/** One task row — checkbox, title, project, deadline badge. Notion-style. */
export function TaskRow({ task, allTasks = [], onToggle, onOpen }) {
  const [open, setOpen] = useState(false)
  const done = task.status === 'done'
  const homework = Number(task.is_homework) === 1 || task.is_homework === true
  const exam = Number(task.is_exam) === 1 || task.is_exam === true
  const recurrenceLabel = formatRecurrenceLabel(task.recurrence)
  const { total, done: subDone } = subtaskProgress(task, allTasks)
  const kids = total > 0 ? subtasksOf(allTasks, task.id) : []

  return (
    <div>
      <div className="group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-zinc-50">
        <Checkbox checked={done} onChange={() => onToggle(task)} label={`Complete ${task.title}`} />

        <SubtaskExpandButton open={open} onToggle={() => setOpen((v) => !v)} total={total} />

        <button
          type="button"
          onClick={() => onOpen(task)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left focus-ring rounded"
        >
          {task.emoji && <span className="shrink-0 text-sm">{task.emoji}</span>}
          <span className={cn('truncate text-sm', done ? 'text-zinc-400 line-through' : 'text-zinc-800')}>
            {task.title}
          </span>
          <SubtaskProgressChip done={subDone} total={total} />
          {exam && (
            <span className="hidden shrink-0 items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-600 sm:inline-flex">
              <GraduationCap className="h-3 w-3" /> Exam
            </span>
          )}
          {homework && !exam && (
            <span className="hidden shrink-0 items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-600 sm:inline-flex">
              <BookOpen className="h-3 w-3" /> HW
            </span>
          )}
          {homework && exam && (
            <span className="hidden shrink-0 items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-600 sm:inline-flex">
              <BookOpen className="h-3 w-3" /> HW
            </span>
          )}
          {Number(task.is_daily) === 1 && (
            <span className="hidden shrink-0 items-center gap-1 rounded-md bg-accent-50 px-1.5 py-0.5 text-[11px] font-medium text-accent-700 sm:inline-flex">
              <Repeat className="h-3 w-3" /> Daily
            </span>
          )}
          {isShopping(task) && (
            <span className="hidden shrink-0 items-center gap-1 rounded-md bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-700 sm:inline-flex">
              <ShoppingCart className="h-3 w-3" /> Buy
            </span>
          )}
          {recurrenceLabel && Number(task.is_daily) !== 1 && (
            <span className="hidden shrink-0 items-center gap-1 text-xs text-zinc-400 sm:flex">
              <Repeat className="h-3 w-3" /> {recurrenceLabel}
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-2">
          {task.project_code && (
            <ProjectTag code={task.project_code} color={task.project_color} className="hidden md:inline-flex" />
          )}
          <DeadlineBadge date={task.due_date} done={done} />
        </div>
      </div>

      {open && kids.length > 0 && (
        <ul className="border-t border-zinc-50 bg-zinc-50/60">
          {kids.map((child) => {
            const childDone = child.status === 'done'
            return (
              <li
                key={child.id}
                className="flex items-center gap-3 py-2 pl-11 pr-3 transition-colors hover:bg-zinc-50"
              >
                <Checkbox
                  checked={childDone}
                  onChange={() => onToggle(child)}
                  label={`Complete ${child.title}`}
                />
                <button
                  type="button"
                  onClick={() => onOpen(child)}
                  className={cn(
                    'min-w-0 flex-1 truncate text-left text-sm focus-ring rounded',
                    childDone ? 'text-zinc-400 line-through' : 'text-zinc-600',
                  )}
                >
                  {child.title}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

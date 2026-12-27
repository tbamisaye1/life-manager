import { createContext, useContext, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn'
import { IconButton } from './IconButton'

// How many sheets this one sits on: decides stacking and which one Escape closes.
const Depth = createContext(0)

/** Bottom sheet on phones, centred dialog on larger screens. Footer stays in view. */
export function Sheet({ onClose, title, subtitle, actions, footer, children, className }) {
  const ref = useRef(null)
  const depth = useContext(Depth)
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })

  useEffect(() => {
    const before = document.activeElement
    ref.current?.focus({ preventScroll: true })
    const onKey = (e) => {
      const covered = [...document.querySelectorAll('[data-sheet]')].some((s) => Number(s.dataset.sheet) > depth)
      if (e.key === 'Escape' && !covered) close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      before?.focus?.({ preventScroll: true })
    }
  }, [depth])

  return createPortal(
    <Depth.Provider value={depth + 1}>
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-900/30 backdrop-blur-sm sm:items-center sm:p-6" style={{ zIndex: 50 + depth }} onClick={onClose}>
      <div
        ref={ref}
        data-sheet={depth}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={cn('flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-zinc-200 bg-white shadow-xl outline-none sm:max-h-[86dvh] sm:max-w-xl sm:rounded-2xl', className)}
      >
        <div className="flex items-start gap-2 border-b border-zinc-100 py-3 pl-4 pr-2 sm:pl-5">
          <div className="min-w-0 flex-1 py-1">
            <h2 className="text-base font-semibold leading-snug text-zinc-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[13px] text-zinc-500">{subtitle}</p>}
          </div>
          {actions}
          <IconButton label="Close" onClick={onClose} className="h-10 w-10"><X className="h-5 w-5" /></IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">{children}</div>
        {footer && <div className="border-t border-zinc-100 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">{footer}</div>}
      </div>
    </div>
    </Depth.Provider>,
    document.body,
  )
}

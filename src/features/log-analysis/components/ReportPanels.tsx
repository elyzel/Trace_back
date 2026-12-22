import { useId, useLayoutEffect, useRef, type KeyboardEventHandler, type ReactNode, type Ref } from 'react'
import { numbers } from './report-format'

export function ReportSectionHeader({ id, title, count, actions, headingRef, as: Heading = 'h2' }: {
  id: string
  title: string
  count?: { value: number; singular: string; plural: string }
  actions?: ReactNode
  headingRef?: Ref<HTMLHeadingElement>
  as?: 'h2' | 'h3' | 'h4'
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <Heading id={id} ref={headingRef} tabIndex={headingRef ? -1 : undefined}
          className="min-w-0 text-lg font-semibold text-white wrap-anywhere">{title}</Heading>
        {count && <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-slate-200 tabular-nums">
          {numbers.format(count.value)} {count.value === 1 ? count.singular : count.plural}
        </span>}
      </div>
      {actions}
    </div>
  )
}

export function ReportDetailPanel({ title, children, onClose, onKeyDown, closeLabel = 'Fechar' }: {
  title: string
  children: ReactNode
  onClose: () => void
  onKeyDown?: KeyboardEventHandler<HTMLElement>
  closeLabel?: string
}) {
  const headingId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => { heading.current?.focus() }, [title])

  return (
    <aside role="dialog" aria-labelledby={headingId}
      className="fixed inset-y-0 right-0 z-40 w-full max-w-lg overflow-auto overscroll-contain border-l border-slate-600 bg-[#111d2c] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:px-5"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          onClose()
          return
        }
        onKeyDown?.(event)
      }}>
      <ReportSectionHeader id={headingId} title={title} headingRef={heading}
        actions={<button type="button" className="secondary-button" onClick={onClose}>{closeLabel}</button>} />
      {children}
    </aside>
  )
}

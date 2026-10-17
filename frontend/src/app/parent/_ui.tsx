import * as React from 'react'
import { cn } from '@/lib/utils'
import { formatMoneyShort } from '@/lib/money'

// Small building blocks shared by the parent pages.

const dayNum = new Intl.DateTimeFormat(undefined, { day: 'numeric' })
const monShort = new Intl.DateTimeFormat(undefined, { month: 'short' })
const wdShort = new Intl.DateTimeFormat(undefined, { weekday: 'short' })

// Calendar-tile date: weekday over a large day number (viewer's own timezone)
export function DateBlock({ date, size = 'md', className }: { date: string | Date; size?: 'md' | 'lg'; className?: string }) {
  const d = new Date(date)
  return (
    <div
      className={cn(
        'flex shrink-0 flex-col items-center justify-center rounded-xl border bg-background text-center',
        size === 'lg' ? 'h-[72px] w-16' : 'h-14 w-12',
        className
      )}
    >
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{wdShort.format(d)}</span>
      <span className={cn('num font-display font-medium leading-none', size === 'lg' ? 'text-[28px]' : 'text-xl')}>{dayNum.format(d)}</span>
      {size === 'lg' && <span className="mt-0.5 text-[11px] text-muted-foreground">{monShort.format(d)}</span>}
    </div>
  )
}

// Compact price for headlines in the teacher's currency: $25, R 150, $25.50
export function priceShort(value: number | string | null | undefined, currency: string | null | undefined) {
  return formatMoneyShort(value, currency)
}

export function initialsOf(...names: (string | null | undefined)[]) {
  return names.filter(Boolean).map(n => n!.trim()[0]).join('').slice(0, 2).toUpperCase() || '?'
}

// Initials avatar. Teachers use the warm gold tone, children the soft green.
export function Avatar({ name, tone = 'gold', size = 'md', className }: {
  name: string
  tone?: 'gold' | 'green'
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const parts = name.trim().split(/\s+/)
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-display font-medium',
        tone === 'gold' ? 'bg-gold-soft text-[hsl(30_60%_28%)]' : 'bg-primary-soft text-primary',
        size === 'sm' && 'h-9 w-9 text-sm',
        size === 'md' && 'h-11 w-11 text-base',
        size === 'lg' && 'h-14 w-14 text-xl',
        className
      )}
    >
      {initialsOf(parts[0], parts.length > 1 ? parts[parts.length - 1] : undefined)}
    </span>
  )
}

// Page title row: title + subtitle on the left, actions on the right
export function PageHeader({ eyebrow, title, subtitle, actions, className }: {
  eyebrow?: React.ReactNode
  title: React.ReactNode
  subtitle?: React.ReactNode
  actions?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('mb-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

// Section heading inside a page
export function SectionHeader({ title, description, action, className }: {
  title: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('mb-4 flex items-end justify-between gap-4', className)}>
      <div>
        <h2 className="text-xl font-medium">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}

// Quiet empty state: one sentence and one action
export function EmptyState({ title, body, action, className }: {
  title: React.ReactNode
  body?: React.ReactNode
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('rounded-2xl border border-dashed bg-card/60 px-6 py-12 text-center', className)}>
      <p className="font-medium">{title}</p>
      {body && <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">{body}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}

// Centered page spinner replacement: a calm skeleton block
export function PageLoading() {
  return (
    <div className="page" role="status" aria-label="Loading">
      <div className="skeleton h-4 w-32 rounded-md" />
      <div className="skeleton mt-4 h-10 w-72 max-w-full rounded-md" />
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        <div className="skeleton h-40 rounded-2xl md:col-span-2" />
        <div className="skeleton h-40 rounded-2xl" />
      </div>
    </div>
  )
}

'use client'

import { ReactNode, useEffect, useLayoutEffect, useRef } from 'react'
import { Badge } from '@/components/ui/badge'
import { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export function StatTile({ label, value, hint, tone = 'default' }: {
  label: string
  value: ReactNode
  hint?: ReactNode
  /** Accepted for compatibility; the KPI row is deliberately icon-free */
  icon?: LucideIcon
  tone?: 'default' | 'positive' | 'warning'
}) {
  const toneDot = tone === 'positive' ? 'bg-success' : tone === 'warning' ? 'bg-gold' : null
  return (
    <div className="min-w-0 px-5 py-5 sm:px-6">
      <p className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
        {toneDot && <span className={cn('h-1.5 w-1.5 rounded-full', toneDot)} />}
        <span className="truncate">{label}</span>
      </p>
      <div className="num mt-2 font-display text-[28px] font-medium leading-none tracking-display">{value}</div>
      {hint && <p className="num mt-2.5 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  )
}

// A single bordered strip of KPIs separated by hairlines (Stripe-style), instead of a grid of boxes
export function KpiRow({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  const grid = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4' }[cols]
  return (
    <div className={cn('grid gap-px overflow-hidden rounded-xl border bg-border shadow-card [&>*]:bg-card', grid)}>
      {children}
    </div>
  )
}

// Card with a header row (title + optional actions) and flush content, used for tables and lists
export function Panel({ title, description, actions, children, className, flush = true }: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  flush?: boolean
}) {
  return (
    <section className={cn('overflow-hidden rounded-xl border bg-card shadow-card', className)}>
      {(title || actions) && (
        <header className="flex flex-col gap-3 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="min-w-0">
            {title && <h2 className="font-sans text-[15px] font-semibold tracking-normal">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={flush ? '' : 'p-5 sm:p-6'}>{children}</div>
    </section>
  )
}

export function LoadingRow() {
  return (
    <div className="space-y-3 py-6" aria-busy="true" aria-label="Loading">
      {[0, 1, 2].map(i => <div key={i} className="skeleton h-10 rounded-lg" style={{ opacity: 1 - i * 0.25 }} />)}
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="px-6 py-14 text-center text-sm text-muted-foreground">{children}</p>
}

type Header = string | { label: string; align?: 'right'; /** Label shown on phones when the column header is blank */ mobileLabel?: string }

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

// Dense, consistent table shell. On desktop a normal table; on phones each row becomes a card
// (see .data-table in globals.css). `titleColumn` is the cell that leads each card on phones.
export function DataTable({ headers, titleColumn = 0, children }: { headers: Header[]; titleColumn?: number; children: ReactNode }) {
  const tbody = useRef<HTMLTableSectionElement>(null)

  // Label every cell with its column header so the phone layout can show "Label ... value"
  useIsomorphicLayoutEffect(() => {
    const labels = headers.map(h => typeof h === 'string' ? h : (h.mobileLabel ?? h.label))
    tbody.current?.querySelectorAll(':scope > tr').forEach(row => {
      let col = 0
      Array.from((row as HTMLTableRowElement).cells).forEach(cell => {
        cell.setAttribute('data-label', labels[col] ?? '')
        if (col === titleColumn) cell.setAttribute('data-title', '')
        else cell.removeAttribute('data-title')
        col += cell.colSpan || 1
      })
    })
  })

  return (
    <div className="overflow-x-auto">
      <table className="data-table w-full text-sm md:[&_td]:whitespace-nowrap md:[&_td]:px-4 md:[&_td]:py-3 md:[&_td:first-child]:pl-6 md:[&_td:last-child]:pr-6">
        <thead className="border-b bg-secondary/40 text-left">
          <tr>
            {headers.map(h => {
              const label = typeof h === 'string' ? h : h.label
              const align = typeof h === 'string' ? undefined : h.align
              return (
                <th
                  key={label}
                  className={cn(
                    'whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6',
                    align === 'right' && 'text-right'
                  )}
                >
                  {label}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody ref={tbody} className="[&>tr]:border-b [&>tr:last-child]:border-0 [&>tr]:transition-colors [&>tr:hover]:bg-secondary/40">{children}</tbody>
      </table>
    </div>
  )
}

type Tone = 'success' | 'warning' | 'info' | 'destructive' | 'neutral' | 'gold'
const TONE_CLASS: Record<Tone, string> = {
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  info: 'bg-info-soft text-info',
  destructive: 'bg-destructive-soft text-destructive',
  neutral: 'bg-secondary text-muted-foreground',
  gold: 'bg-gold-soft text-[hsl(30_60%_28%)]',
}

const STATUS_STYLES: Record<string, { label: string; tone: Tone }> = {
  // classes
  scheduled: { label: 'Awaiting payment', tone: 'warning' },
  confirmed: { label: 'Confirmed', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  // payments / payouts
  pending: { label: 'Pending', tone: 'warning' },
  authorized: { label: 'Card hold placed', tone: 'info' },
  processing: { label: 'Processing', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  failed: { label: 'Failed', tone: 'destructive' },
  refunded: { label: 'Refunded', tone: 'neutral' },
  // earnings
  held: { label: 'Held', tone: 'neutral' },
  available: { label: 'Available', tone: 'info' },
  paid_out: { label: 'Paid out', tone: 'success' },
  reversed: { label: 'Reversed', tone: 'destructive' },
  // teachers
  interviewed: { label: 'Interviewed', tone: 'info' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'destructive' }
}

export function StatusBadge({ status, label }: { status?: string | null; label?: string }) {
  if (!status) return <span className="text-muted-foreground">—</span>
  const style = STATUS_STYLES[status] || { label: status, tone: 'neutral' as Tone }
  return (
    <Badge variant="outline" className={cn('gap-1.5 whitespace-nowrap border-transparent font-medium', TONE_CLASS[style.tone])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {label || style.label}
    </Badge>
  )
}

export const PROVIDER_LABELS: Record<string, string> = {
  payfast: 'PayFast',
  stripe: 'Stripe',
  paypal: 'PayPal'
}

// Native select styled like the other inputs; handy for compact filter bars
export function FilterSelect({ value, onChange, options, label }: {
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
  label: string
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <select
        className="h-9 rounded-full border border-input bg-card pl-3.5 pr-8 text-sm transition-colors hover:border-foreground/25 focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/10"
        value={value}
        onChange={e => onChange(e.target.value)}
      >
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

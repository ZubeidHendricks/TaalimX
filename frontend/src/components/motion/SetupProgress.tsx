'use client'

import Link from 'next/link'
import { motion } from 'framer-motion'
import { Check, ChevronRight } from 'lucide-react'
import { softSpring } from '@/lib/motion'
import { cn } from '@/lib/utils'

export type SetupItem = { label: string; description?: string; done: boolean; href: string }

// Goal-gradient checklist: "2 of 3 done" with a bar that fills as steps are completed.
export function SetupProgress({ title, items }: { title: string; items: SetupItem[] }) {
  const done = items.filter(i => i.done).length
  const pct = items.length ? (done / items.length) * 100 : 0
  const next = items.find(i => !i.done)
  return (
    <div className="rounded-2xl border bg-card p-6 shadow-card">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-medium">{title}</h2>
        <span className="num text-sm font-medium text-muted-foreground">
          {done} of {items.length} done
        </span>
      </div>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={items.length}>
        <motion.div
          className="h-full rounded-full bg-primary"
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={softSpring}
        />
      </div>
      <ul className="mt-5 space-y-1">
        {items.map(item => (
          <li key={item.label}>
            <Link
              href={item.href}
              className={cn(
                'group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors duration-150 ease-out hover:bg-secondary',
                item === next && 'bg-primary-soft hover:bg-primary-soft'
              )}
            >
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs',
                  item.done ? 'border-success bg-success text-success-foreground' : 'border-foreground/20 bg-card'
                )}
              >
                {item.done && <Check className="h-3.5 w-3.5" />}
              </span>
              <span className="flex-1">
                <span className={cn('block text-sm font-medium', item.done && 'text-muted-foreground line-through decoration-muted-foreground/40')}>
                  {item.label}
                </span>
                {item.description && !item.done && <span className="block text-xs text-muted-foreground">{item.description}</span>}
              </span>
              {!item.done && <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform duration-150 ease-out group-hover:translate-x-0.5" />}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

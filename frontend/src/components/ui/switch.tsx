'use client'

import { motion } from 'framer-motion'
import { spring } from '@/lib/motion'
import { cn } from '@/lib/utils'

// Accessible on/off switch with a springy knob
export function Switch({
  checked,
  onCheckedChange,
  disabled,
  id,
  'aria-describedby': describedBy
}: {
  checked: boolean
  onCheckedChange: (next: boolean) => void
  disabled?: boolean
  id?: string
  'aria-describedby'?: string
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full px-0.5 transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'justify-end bg-primary' : 'justify-start bg-muted-foreground/25'
      )}
    >
      <motion.span layout transition={spring} className="h-5 w-5 rounded-full bg-white shadow-sm" />
    </button>
  )
}

'use client'

import { useEffect } from 'react'
import { celebrate } from '@/lib/motion'
import { cn } from '@/lib/utils'

// The "peak" moment after booking or paying: drawn check, gentle pop, small confetti burst.
export function SuccessCelebration({
  title,
  children,
  actions,
  confetti = true,
  className
}: {
  title: string
  children?: React.ReactNode
  actions?: React.ReactNode
  confetti?: boolean
  className?: string
}) {
  useEffect(() => {
    if (confetti) celebrate()
  }, [confetti])

  return (
    <div className={cn('flex flex-col items-center text-center', className)} role="status">
      <div className="relative mb-5 h-20 w-20">
        <span className="animate-ring-grow absolute inset-0 rounded-full bg-success-soft" />
        <svg viewBox="0 0 52 52" className="animate-pop-in relative h-20 w-20" aria-hidden>
          <circle cx="26" cy="26" r="20" className="fill-primary" />
          <path d="M16 27l7 7 13-15" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="animate-draw-check" />
        </svg>
      </div>
      <h2 className="animate-rise-in text-3xl font-medium">{title}</h2>
      {children && <div className="animate-rise-in mt-2 max-w-md text-muted-foreground [animation-delay:80ms]">{children}</div>}
      {actions && <div className="animate-rise-in mt-6 flex flex-wrap justify-center gap-3 [animation-delay:160ms]">{actions}</div>}
    </div>
  )
}

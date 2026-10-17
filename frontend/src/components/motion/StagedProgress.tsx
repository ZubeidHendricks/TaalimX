'use client'

import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Loader2 } from 'lucide-react'
import { easeOut } from '@/lib/motion'

// Shows what the system is doing while a request runs ("labor illusion"). It only reflects
// real waiting: steps advance while `active` and never hold the UI back once the work is done.
export function StagedProgress({ steps, active, stepMs = 650 }: { steps: string[]; active: boolean; stepMs?: number }) {
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (!active) {
      setIndex(0)
      return
    }
    const timer = setInterval(() => setIndex(i => Math.min(i + 1, steps.length - 1)), stepMs)
    return () => clearInterval(timer)
  }, [active, steps.length, stepMs])

  if (!active) return null
  return (
    <ul className="space-y-1.5 text-sm" aria-live="polite">
      <AnimatePresence initial={false}>
        {steps.slice(0, index + 1).map((step, i) => (
          <motion.li
            key={step}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={easeOut}
            className="flex items-center gap-2 text-muted-foreground"
          >
            {i < index ? (
              <Check className="h-4 w-4 text-primary" />
            ) : (
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
            )}
            <span className={i < index ? '' : 'text-foreground'}>{step}</span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}

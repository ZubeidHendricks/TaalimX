'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { MailWarning, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { api, apiError } from '@/lib/api'
import { easeOut } from '@/lib/motion'

// Soft nudge for unverified accounts. Dismissal lasts for this browser session.
export function VerifyEmailBanner() {
  const { user, isAuthenticated, emailVerified } = useAuth()
  const pathname = usePathname()
  const [dismissed, setDismissed] = useState(true)
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState('')
  const key = user ? `verify-banner-dismissed:${user.id}` : ''

  useEffect(() => {
    if (!key) return
    try {
      setDismissed(sessionStorage.getItem(key) === '1')
    } catch {
      setDismissed(false)
    }
  }, [key])

  const dismiss = () => {
    setDismissed(true)
    try { sessionStorage.setItem(key, '1') } catch { /* private mode */ }
  }

  const resend = async () => {
    setState('sending')
    try {
      await api.post('/api/auth/resend-verification')
      setState('sent')
    } catch (err) {
      setError(apiError(err, 'Could not send the email'))
      setState('error')
    }
  }

  // The live classroom is full screen
  const show = isAuthenticated && !emailVerified && !dismissed && !pathname?.startsWith('/classroom/')
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={easeOut}
          className="overflow-hidden border-b border-warning/15 bg-warning-soft"
        >
          <div className="container flex flex-wrap items-center gap-3 py-2.5 text-sm text-foreground/85">
            <MailWarning className="h-4 w-4 shrink-0 text-warning" />
            <p className="flex-1">
              {state === 'sent'
                ? <>We sent a new link to <span className="font-medium">{user?.email}</span>. It works for 48 hours.</>
                : <>Please confirm your email (<span className="font-medium">{user?.email}</span>) so lesson reminders and receipts reach you.</>}
              {state === 'error' && <span className="ml-1 text-destructive">{error}</span>}
            </p>
            {state !== 'sent' && (
              <Button size="sm" variant="outline" onClick={resend} disabled={state === 'sending'}>
                {state === 'sending' ? 'Sending…' : 'Resend email'}
              </Button>
            )}
            <button onClick={dismiss} className="rounded-full p-1.5 text-foreground/60 transition-colors hover:bg-foreground/5 hover:text-foreground" aria-label="Dismiss">
              <X className="h-4 w-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

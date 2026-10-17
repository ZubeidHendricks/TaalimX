'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import axios from 'axios'
import { Button } from '@/components/ui/button'
import { Loader2, MailWarning } from 'lucide-react'
import { AuthShell, AuthStatus } from '../AuthShell'
import { SuccessCelebration } from '@/components/motion/SuccessCelebration'
import { API_URL, api, apiError } from '@/lib/api'
import { useAuth } from '@/contexts/AuthContext'

function dashboardFor(role?: string) {
  return role === 'teacher' ? '/teacher/dashboard' : role === 'admin' ? '/admin/dashboard' : role === 'parent' ? '/parent/dashboard' : '/sign-in'
}

function Verify() {
  const token = useSearchParams().get('token') || ''
  const { user, isAuthenticated, refreshUser } = useAuth()
  const [state, setState] = useState<'checking' | 'verified' | 'expired'>(token ? 'checking' : 'expired')
  const [resend, setResend] = useState<'idle' | 'sending' | 'sent' | string>('idle')
  const ran = useRef(false)

  useEffect(() => {
    if (!token || ran.current) return
    ran.current = true // the token is single use: don't send it twice in dev strict mode
    axios.post(`${API_URL}/api/auth/verify-email`, { token })
      .then(() => {
        setState('verified')
        refreshUser()
      })
      .catch(() => setState('expired'))
  }, [token, refreshUser])

  const resendEmail = async () => {
    setResend('sending')
    try {
      await api.post('/api/auth/resend-verification')
      setResend('sent')
    } catch (err) {
      setResend(apiError(err, 'Could not send the email'))
    }
  }

  if (state === 'checking') {
    return (
      <div className="flex items-center gap-3 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
        <p className="text-[15px]">Confirming your email…</p>
      </div>
    )
  }

  if (state === 'verified') {
    return (
      <div>
        <SuccessCelebration
          title="Email confirmed"
          actions={
            <Button asChild>
              <Link href={dashboardFor(user?.role)}>{isAuthenticated ? 'Go to my dashboard' : 'Sign in'}</Link>
            </Button>
          }
        >
          Thank you. Lesson reminders and receipts will now reach your inbox.
        </SuccessCelebration>
      </div>
    )
  }

  return (
    <AuthStatus
      icon={<MailWarning />}
      tone="warning"
      title="This link has expired"
      actions={
        isAuthenticated ? (
          <div className="space-y-2">
            <Button onClick={resendEmail} disabled={resend === 'sending' || resend === 'sent'}>
              {resend === 'sending' ? 'Sending…' : resend === 'sent' ? 'Sent, check your inbox' : 'Send a new link'}
            </Button>
            {resend !== 'idle' && resend !== 'sending' && resend !== 'sent' && <p className="text-sm text-destructive">{resend}</p>}
          </div>
        ) : (
          <Button asChild>
            <Link href="/sign-in">Sign in to get a new link</Link>
          </Button>
        )
      }
    >
      Confirmation links work once and expire after 48 hours, or the email may already be confirmed.
    </AuthStatus>
  )
}

export default function VerifyEmail() {
  return (
    <AuthShell>
      <Suspense fallback={null}>
        <Verify />
      </Suspense>
    </AuthShell>
  )
}

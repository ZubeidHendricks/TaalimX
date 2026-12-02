'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import axios from 'axios'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { Label } from '@/components/ui/label'
import { Check, Clock } from 'lucide-react'
import { AuthShell, AuthStatus } from '../AuthShell'
import { API_URL, apiError, apiErrorCode } from '@/lib/api'
import { cn } from '@/lib/utils'

function ResetForm() {
  const router = useRouter()
  const token = useSearchParams().get('token') || ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [expired, setExpired] = useState(!token)

  const longEnough = password.length >= 8
  const matches = password.length > 0 && password === confirm

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!longEnough || !matches) return
    setSaving(true)
    setError(null)
    try {
      await axios.post(`${API_URL}/api/auth/reset-password`, { token, password })
      router.push('/sign-in?reset=1')
    } catch (err) {
      if (apiErrorCode(err) === 'INVALID_TOKEN') setExpired(true)
      else setError(apiError(err, 'Could not update your password'))
      setSaving(false)
    }
  }

  if (expired) {
    return (
      <AuthStatus
        icon={<Clock />}
        tone="warning"
        title="This link has expired"
        actions={
          <Button asChild>
            <Link href="/forgot-password">Send a new link</Link>
          </Button>
        }
      >
        Reset links work once and only for an hour. Ask for a new one and use the latest email.
      </AuthStatus>
    )
  }

  const Rule = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => (
    <li className={cn('flex items-center gap-1.5 transition-colors duration-200 ease-out', ok ? 'text-success' : 'text-muted-foreground')}>
      <Check className={cn('h-3.5 w-3.5 transition-opacity duration-200 ease-out', ok ? 'opacity-100' : 'opacity-30')} />
      {children}
    </li>
  )

  return (
    <>
      <div className="mb-8">
        <h1 className="font-display text-[34px] font-medium leading-[1.1] tracking-display">Choose a new password</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">You&apos;ll be signed out on your other devices.</p>
      </div>
      <form onSubmit={submit} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="password">New password</Label>
          <PasswordInput id="password" autoComplete="new-password" value={password}
            onChange={(e) => setPassword(e.target.value)} required autoFocus />
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm">Confirm new password</Label>
          <PasswordInput id="confirm" autoComplete="new-password" value={confirm}
            onChange={(e) => setConfirm(e.target.value)} required />
        </div>
        <ul className="space-y-1.5 text-[13px]">
          <Rule ok={longEnough}>At least 8 characters</Rule>
          <Rule ok={matches}>Both passwords match</Rule>
        </ul>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={saving || !longEnough || !matches}>
          {saving ? 'Saving…' : 'Update password'}
        </Button>
      </form>
    </>
  )
}

export default function ResetPassword() {
  return (
    <AuthShell>
      <Suspense fallback={null}>
        <ResetForm />
      </Suspense>
    </AuthShell>
  )
}

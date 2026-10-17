'use client'

import { useState } from 'react'
import Link from 'next/link'
import axios from 'axios'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ArrowLeft, MailCheck } from 'lucide-react'
import { AuthShell, AuthStatus } from '../AuthShell'
import { API_URL, apiError } from '@/lib/api'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSending(true)
    setError(null)
    try {
      await axios.post(`${API_URL}/api/auth/forgot-password`, { email })
      setSent(true)
    } catch (err) {
      setError(apiError(err, 'Could not send the reset link. Please try again.'))
    } finally {
      setSending(false)
    }
  }

  if (sent) {
    return (
      <AuthShell>
        <AuthStatus
          icon={<MailCheck />}
          title="Check your email"
          actions={
            <Button variant="outline" asChild>
              <Link href="/sign-in">Back to sign in</Link>
            </Button>
          }
        >
          <p>
            If an account exists for <span className="font-medium text-foreground">{email}</span>, we sent a link to
            reset your password. It works for 1 hour.
          </p>
          <p className="mt-3 text-sm">Nothing arrived? Check your spam folder, or try again in a few minutes.</p>
        </AuthStatus>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle={<>Enter the email you signed up with and we&apos;ll send you a link to choose a new one.</>}
    >
      <form onSubmit={submit} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" value={email}
            onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={sending || !email}>
          {sending ? 'Sending link…' : 'Send reset link'}
        </Button>
      </form>
      <Link href="/sign-in" className="mt-8 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to sign in
      </Link>
    </AuthShell>
  )
}

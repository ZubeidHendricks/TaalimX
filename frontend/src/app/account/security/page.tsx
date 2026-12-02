'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/use-toast'
import { AccountNav } from '@/components/AccountNav'
import { useAuth, withAuth } from '@/contexts/AuthContext'
import { apiError } from '@/lib/api'

function Security() {
  const { changePassword } = useAuth()
  const { toast } = useToast()
  const [form, setForm] = useState({ current: '', next: '', confirm: '' })
  const [saving, setSaving] = useState(false)

  const valid = form.current && form.next.length >= 8 && form.next === form.confirm

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid) return
    setSaving(true)
    try {
      await changePassword(form.current, form.next)
      setForm({ current: '', next: '', confirm: '' })
      toast({ title: 'Password updated', description: 'Other devices have been signed out.' })
    } catch (err) {
      toast({ title: 'Not updated', description: apiError(err, 'Could not change your password'), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page max-w-2xl">
      <h1 className="page-title mb-6">Settings</h1>
      <AccountNav />
      <section className="rounded-2xl border bg-card p-6 shadow-card">
        <h2 className="text-xl font-medium">Change password</h2>
        <p className="mt-1 text-sm text-muted-foreground">This signs you out on your other devices.</p>
        <div className="mt-6">
          <form onSubmit={submit} className="space-y-5">
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between">
                <Label htmlFor="current">Current password</Label>
                <Link href="/forgot-password" className="text-xs font-medium text-primary hover:underline">Forgot it?</Link>
              </div>
              <PasswordInput id="current" autoComplete="current-password" value={form.current}
                onChange={e => setForm({ ...form, current: e.target.value })} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="next">New password</Label>
              <PasswordInput id="next" autoComplete="new-password" value={form.next}
                onChange={e => setForm({ ...form, next: e.target.value })} required minLength={8} />
              <p className="text-xs text-muted-foreground">At least 8 characters.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm">Confirm new password</Label>
              <PasswordInput id="confirm" autoComplete="new-password" value={form.confirm}
                onChange={e => setForm({ ...form, confirm: e.target.value })} required />
              {form.confirm && form.next !== form.confirm && <p className="text-xs text-destructive">Passwords don&apos;t match.</p>}
            </div>
            <Button type="submit" disabled={saving || !valid}>{saving ? 'Updating…' : 'Update password'}</Button>
          </form>
        </div>
      </section>
    </div>
  )
}

export default withAuth(Security)

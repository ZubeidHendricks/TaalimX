'use client'

import { useEffect, useState } from 'react'
import axios from 'axios'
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
      <DeleteAccount />
    </div>
  )
}

function DeleteAccount() {
  const { logout } = useAuth()
  const { toast } = useToast()
  const [check, setCheck] = useState<{ canDelete: boolean; reason: string | null } | null>(null)
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [deleting, setDeleting] = useState(false)
  const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` })

  useEffect(() => {
    axios.get(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/delete-account`, { headers: headers() })
      .then(r => setCheck(r.data))
      .catch(() => setCheck(null))
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password) return
    setDeleting(true)
    try {
      await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/delete-account`, { password }, { headers: headers() })
      toast({ title: 'Account deleted', description: 'Your account and personal details have been removed.' })
      logout()
    } catch (err) {
      toast({ title: 'Not deleted', description: apiError(err, 'Could not delete your account'), variant: 'destructive' })
      setDeleting(false)
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-destructive/30 bg-card p-6 shadow-card">
      <h2 className="text-xl font-medium">Delete account</h2>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        Removes your name, contact details, saved cards and any children&rsquo;s profiles, and you won&rsquo;t be able to
        sign in again. Records of past classes and payments are kept without your personal details. This can&rsquo;t be undone.
      </p>
      {check && !check.canDelete ? (
        <p className="mt-4 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning">{check.reason}</p>
      ) : !open ? (
        <Button variant="outline" className="mt-5 border-destructive/40 text-destructive hover:bg-destructive-soft hover:text-destructive"
          onClick={() => setOpen(true)} disabled={!check}>
          Delete my account
        </Button>
      ) : (
        <form onSubmit={submit} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="delete-password">Enter your password to confirm</Label>
            <PasswordInput id="delete-password" autoComplete="current-password" value={password}
              onChange={e => setPassword(e.target.value)} required />
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" disabled={deleting || !password}>
              {deleting ? 'Deleting…' : 'Delete my account'}
            </Button>
            <Button type="button" variant="ghost" onClick={() => { setOpen(false); setPassword('') }} disabled={deleting}>Cancel</Button>
          </div>
        </form>
      )}
    </section>
  )
}

export default withAuth(Security)

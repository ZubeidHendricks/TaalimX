'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/use-toast'
import { CheckCircle2 } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { apiError } from '@/lib/api'
import { AuthShell, AuthNotice } from '../AuthShell'

function SignInForm() {
  const { login } = useAuth()
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const justReset = searchParams.get('reset') === '1'

  const [isLoading, setIsLoading] = useState(false)
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)

    try {
      // Stores the session and redirects to the right dashboard
      await login(formData.email, formData.password)
    } catch (error: any) {
      toast({
        title: 'Error',
        description: apiError(error, 'Failed to sign in'),
        variant: 'destructive'
      })
      setIsLoading(false)
    }
  }

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to see your lessons, teachers and payments.">
      {justReset && (
        <AuthNotice icon={<CheckCircle2 />}>Your password was updated. Sign in with your new password.</AuthNotice>
      )}
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            required
            autoFocus
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link href="/forgot-password" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            value={formData.password}
            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
            required
          />
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
          {isLoading ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <p className="mt-8 border-t pt-6 text-sm text-muted-foreground">
        New to TaalimX?{' '}
        <Link href="/sign-up" className="font-medium text-foreground underline decoration-foreground/20 underline-offset-4 hover:decoration-foreground">
          Create an account
        </Link>
      </p>
    </AuthShell>
  )
}

export default function SignIn() {
  return (
    <Suspense fallback={null}>
      <SignInForm />
    </Suspense>
  )
}

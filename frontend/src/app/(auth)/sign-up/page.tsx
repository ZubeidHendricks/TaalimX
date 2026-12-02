'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useToast } from '@/components/ui/use-toast'
import { Check, GraduationCap, Users } from 'lucide-react'
import { AuthShell } from '../AuthShell'
import { cn } from '@/lib/utils'
import axios from 'axios'
import { deviceTimezone } from '@/lib/time'

export default function SignUp() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { toast } = useToast()
  
  const [isLoading, setIsLoading] = useState(false)
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    role: searchParams.get('role') || 'parent',
    firstName: '',
    lastName: '',
    phoneNumber: ''
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (formData.password !== formData.confirmPassword) {
      toast({
        title: 'Error',
        description: 'Passwords do not match',
        variant: 'destructive'
      })
      return
    }

    setIsLoading(true)

    try {
      const response = await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/register`, {
        email: formData.email,
        password: formData.password,
        role: formData.role,
        firstName: formData.firstName,
        lastName: formData.lastName,
        phoneNumber: formData.phoneNumber,
        // Lets the API send emails and WhatsApp reminders in this person's local time
        timezone: deviceTimezone()
      })

      // Store token in localStorage
      localStorage.setItem('token', response.data.token)
      localStorage.setItem('user', JSON.stringify(response.data.user))

      toast({
        title: 'Success',
        description: 'Account created successfully!',
      })

      // Redirect based on role
      if (formData.role === 'teacher') {
        router.push('/teacher/onboarding')
      } else {
        router.push('/parent/onboarding')
      }
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.response?.data?.error || 'Failed to create account',
        variant: 'destructive'
      })
    } finally {
      setIsLoading(false)
    }
  }

  const roles = [
    { value: 'parent', title: 'I’m a parent', body: 'Book lessons for my children', icon: Users },
    { value: 'teacher', title: 'I’m a teacher', body: 'Apply to teach on TaalimX', icon: GraduationCap },
  ]

  return (
    <AuthShell
      title="Create your account"
      subtitle="It takes about two minutes. You can add your children or your teaching details next."
      aside={formData.role === 'teacher'
        ? <>Teach the Qur&rsquo;an on your own hours, and get paid for every lesson.</>
        : <>Find a teacher your child will look forward to seeing every week.</>}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium leading-none">I&rsquo;m signing up as</legend>
          <RadioGroup
            value={formData.role}
            onValueChange={(value) => setFormData({ ...formData, role: value })}
            className="grid grid-cols-2 gap-3"
          >
            {roles.map(({ value, title, body, icon: Icon }) => {
              const selected = formData.role === value
              return (
                <div key={value}>
                  <RadioGroupItem value={value} id={value} className="peer sr-only" />
                  <Label
                    htmlFor={value}
                    className={cn(
                      'relative flex h-full cursor-pointer flex-col gap-3 rounded-xl border bg-card p-4 transition-[border-color,box-shadow,background-color] duration-150',
                      'hover:border-foreground/25 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2',
                      selected && 'border-primary bg-primary-soft/40 shadow-[0_0_0_1px_hsl(var(--primary))] hover:border-primary'
                    )}
                  >
                    <span className={cn('flex h-9 w-9 items-center justify-center rounded-full transition-colors', selected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground/70')}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-[15px] font-semibold">{title}</span>
                      <span className="mt-0.5 block text-[13px] font-normal leading-snug text-muted-foreground">{body}</span>
                    </span>
                    <span className={cn('absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full border transition-all', selected ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card')}>
                      {selected && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                  </Label>
                </div>
              )
            })}
          </RadioGroup>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="firstName">First name</Label>
            <Input
              id="firstName"
              autoComplete="given-name"
              value={formData.firstName}
              onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lastName">Last name</Label>
            <Input
              id="lastName"
              autoComplete="family-name"
              value={formData.lastName}
              onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
              required
            />
          </div>
        </div>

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
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="phoneNumber">Mobile number</Label>
          <Input
            id="phoneNumber"
            type="tel"
            autoComplete="tel"
            placeholder="Include your country code"
            value={formData.phoneNumber}
            onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <PasswordInput
              id="password"
              autoComplete="new-password"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirm password</Label>
            <PasswordInput
              id="confirmPassword"
              autoComplete="new-password"
              value={formData.confirmPassword}
              onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
              required
            />
          </div>
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
          {isLoading ? 'Creating account…' : 'Create account'}
        </Button>
      </form>

      <p className="mt-8 border-t pt-6 text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link href="/sign-in" className="font-medium text-foreground underline decoration-foreground/20 underline-offset-4 hover:decoration-foreground">
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}

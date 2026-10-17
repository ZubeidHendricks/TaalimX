'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { X } from 'lucide-react'

export default function PaymentCancelled() {
  const router = useRouter()

  useEffect(() => {
    // Clean up any pending payment data
    localStorage.removeItem('pendingClassId')
  }, [])

  const handleRetry = () => {
    router.push('/parent/teachers')
  }

  const handleDashboard = () => {
    router.push('/parent/dashboard')
  }

  return (
    <div className="container max-w-lg py-12 md:py-20">
      <div className="rounded-2xl border bg-card p-6 shadow-card sm:p-8">
        <span className="mb-5 flex h-11 w-11 items-center justify-center rounded-full bg-secondary text-muted-foreground" aria-hidden>
          <X className="h-5 w-5" />
        </span>
        <h1 className="font-display text-2xl font-medium">Payment cancelled</h1>
        <p className="mt-2 text-muted-foreground">
          You left the payment page before paying, so nothing was charged. Your lesson isn&apos;t confirmed until it&apos;s paid.
        </p>
        <div className="mt-8 flex flex-col gap-2 sm:flex-row">
          <Button size="lg" onClick={handleRetry} className="flex-1">
            Find a teacher
          </Button>
          <Button size="lg" onClick={handleDashboard} variant="outline" className="flex-1">
            Back to home
          </Button>
        </div>
      </div>
    </div>
  )
}

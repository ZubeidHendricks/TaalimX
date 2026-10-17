'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { X, Clock } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import { SuccessCelebration } from '@/components/motion/SuccessCelebration'
import { StagedProgress } from '@/components/motion/StagedProgress'
import { formatDateTime } from '@/lib/time'

const providerName = (p: string | null) => (p === 'stripe' ? 'Stripe' : p === 'paypal' ? 'PayPal' : 'PayFast')

interface PaymentStatus {
  id: number
  status: 'pending' | 'completed' | 'failed' | 'cancelled' | 'refunded'
  amount: string
  currency: string
  payment_method: string
  class_status: string
  subject: string
  start_time: string
}

type ViewState = 'processing' | 'success' | 'pending' | 'failed'

const POLL_INTERVAL_MS = 2000
const POLL_ATTEMPTS = 15

export default function PaymentSuccess() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [view, setView] = useState<ViewState>('processing')
  const [payment, setPayment] = useState<PaymentStatus | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const started = useRef(false)

  const classId = searchParams.get('class_id')
  const provider = searchParams.get('provider')

  useEffect(() => {
    if (started.current) return
    started.current = true

    if (!localStorage.getItem('token')) {
      router.push('/sign-in')
      return
    }
    if (!classId) {
      setView('failed')
      setErrorMessage('We could not tell which class this payment was for.')
      return
    }

    let cancelled = false

    const pollStatus = async () => {
      for (let attempt = 0; attempt < POLL_ATTEMPTS && !cancelled; attempt++) {
        try {
          const status = await api.get<PaymentStatus>(`/api/checkout/status/${classId}`)
          setPayment(status)
          if (status.status === 'completed') {
            setView('success')
            return
          }
          if (status.status === 'failed' || status.status === 'cancelled') {
            setView('failed')
            setErrorMessage('The payment was not completed.')
            return
          }
        } catch (error) {
          // The payment row may not be visible yet; keep polling
        }
        await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS))
      }
      // The provider hasn't notified us yet; it usually arrives within a few minutes.
      if (!cancelled) setView('pending')
    }

    const run = async () => {
      // PayPal sends the parent back with ?token=<orderId>; we capture server-side.
      const paypalOrderId = searchParams.get('token')
      if (provider === 'paypal' && paypalOrderId) {
        try {
          await api.post('/api/checkout/paypal/capture', { orderId: paypalOrderId })
        } catch (error) {
          setView('failed')
          setErrorMessage(apiError(error, 'PayPal could not complete the payment.'))
          return
        }
      }
      await pollStatus()
    }

    run()
    return () => { cancelled = true }
  }, [classId, provider, router, searchParams])

  return (
    <div className="container max-w-lg py-12 md:py-20">
      {view === 'success' ? (
        <div className="rounded-2xl border bg-card px-6 py-12 shadow-card">
          <SuccessCelebration
            title="Payment received"
            actions={
              <Button size="lg" onClick={() => router.push('/parent/classes')}>See my lessons</Button>
            }
          >
            {payment ? (
              <>
                <p>
                  <span className="font-medium text-foreground">{payment.subject}</span>
                  {payment.start_time && <> on <span className="num">{formatDateTime(payment.start_time)}</span></>} is confirmed.
                </p>
                <p className="mt-2 text-sm">
                  <span className="num">{formatMoney(payment.amount, payment.currency)}</span> is held safely by TaalimX and released to the teacher once the lesson is completed.
                </p>
              </>
            ) : 'Your lesson is confirmed.'}
          </SuccessCelebration>
        </div>
      ) : (
        <div className="rounded-2xl border bg-card p-6 shadow-card sm:p-8">
          {view !== 'processing' && (
            <span
              className={`mb-5 flex h-11 w-11 items-center justify-center rounded-full ${view === 'failed' ? 'bg-destructive-soft text-destructive' : 'bg-warning-soft text-warning'}`}
              aria-hidden
            >
              {view === 'failed' ? <X className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
            </span>
          )}
          <h1 className="font-display text-2xl font-medium">
            {view === 'processing' && 'Confirming your payment'}
            {view === 'pending' && 'Payment still processing'}
            {view === 'failed' && 'Payment not completed'}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {view === 'processing' && 'This usually takes a few seconds.'}
            {view === 'pending' && 'We haven’t received confirmation yet. It can take a few minutes; your lesson will update automatically.'}
            {view === 'failed' && (errorMessage || 'There was an issue with your payment.')}
          </p>

          {view === 'processing' && (
            <div className="mt-6">
              <StagedProgress
                active
                stepMs={1400}
                steps={[`Waiting for ${providerName(provider)}…`, 'Checking the payment…', 'Confirming your lesson…']}
              />
            </div>
          )}

          {payment && view === 'pending' && (
            <dl className="mt-6 space-y-2 rounded-xl bg-secondary px-4 py-4 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Lesson</dt><dd className="font-medium">{payment.subject}</dd></div>
              {payment.start_time && (
                <div className="flex justify-between gap-4"><dt className="text-muted-foreground">When</dt><dd className="num font-medium">{formatDateTime(payment.start_time)}</dd></div>
              )}
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Amount</dt><dd className="num font-medium">{formatMoney(payment.amount, payment.currency)}</dd></div>
              <p className="pt-2 text-muted-foreground">Your payment is held by TaalimX and released to the teacher once the lesson is completed.</p>
            </dl>
          )}

          <div className="mt-8 flex flex-col gap-2 sm:flex-row">
            {view === 'failed' ? (
              <>
                <Button size="lg" onClick={() => router.push('/parent/classes')} className="flex-1">
                  Try again
                </Button>
                <Button size="lg" onClick={() => router.push('/parent/dashboard')} variant="outline" className="flex-1">
                  Back to home
                </Button>
              </>
            ) : (
              <Button size="lg" onClick={() => router.push('/parent/classes')} className="w-full" disabled={view === 'processing'}>
                See my lessons
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

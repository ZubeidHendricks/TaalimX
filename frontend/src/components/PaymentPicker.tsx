'use client'

import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { ChevronRight, CreditCard, Loader2, ShieldCheck } from 'lucide-react'
import { api, apiError, goToCheckout, CheckoutResponse } from '@/lib/api'
import { formatMoney } from '@/lib/money'

interface Provider {
  id: 'payfast' | 'stripe' | 'paypal'
  label: string
}

interface PaymentPickerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  classId: number | null
  amount?: number | string
  // Currency of the lesson; only providers that can charge it are offered
  currency?: string | null
  description?: string
}

export default function PaymentPicker({ open, onOpenChange, classId, amount, currency, description }: PaymentPickerProps) {
  const { toast } = useToast()
  const [providers, setProviders] = useState<Provider[]>([])
  const [loadingProviders, setLoadingProviders] = useState(false)
  const [submitting, setSubmitting] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setLoadingProviders(true)
    api.get<Provider[]>(`/api/checkout/providers${currency ? `?currency=${encodeURIComponent(currency)}` : ''}`)
      .then(setProviders)
      .catch(error => toast({ title: 'Error', description: apiError(error, 'Could not load payment options'), variant: 'destructive' }))
      .finally(() => setLoadingProviders(false))
  }, [open, currency, toast])

  const pay = async (provider: Provider['id']) => {
    if (!classId) return
    setSubmitting(provider)
    try {
      const response = await api.post<CheckoutResponse>('/api/checkout', { classId, provider })
      goToCheckout(response.checkout)
    } catch (error) {
      toast({ title: 'Payment failed to start', description: apiError(error), variant: 'destructive' })
      setSubmitting(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Pay for this lesson</DialogTitle>
          <DialogDescription>
            {description || 'Choose how you would like to pay.'}
          </DialogDescription>
        </DialogHeader>

        {amount !== undefined && (
          <div className="flex items-baseline justify-between rounded-xl bg-secondary px-5 py-4">
            <p className="text-sm text-muted-foreground">Amount due</p>
            <p className="num font-display text-3xl font-medium">{formatMoney(amount, currency)}</p>
          </div>
        )}

        <div className="space-y-2">
          {loadingProviders && (
            <div className="flex justify-center py-6">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
          {!loadingProviders && providers.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No payment methods are available right now. Please try again later.
            </p>
          )}
          {providers.map(provider => (
            <button
              key={provider.id}
              type="button"
              className="group flex w-full items-center gap-3 rounded-xl border bg-card px-4 py-3.5 text-left text-[15px] font-medium transition-colors hover:border-foreground/30 hover:bg-secondary/50 disabled:opacity-50"
              disabled={!!submitting}
              onClick={() => pay(provider.id)}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground/70">
                {submitting === provider.id
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : <CreditCard className="h-4 w-4" />}
              </span>
              <span className="flex-1">{provider.label}</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </button>
          ))}
        </div>

        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-px h-4 w-4 shrink-0 text-success" />
          Your payment is held by TaalimX and only released to the teacher after the lesson is completed.
        </p>
      </DialogContent>
    </Dialog>
  )
}

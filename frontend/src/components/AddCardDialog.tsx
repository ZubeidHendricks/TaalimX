'use client'

import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { ChevronRight, CreditCard, Loader2, ShieldCheck } from 'lucide-react'
import { api, apiError, goToCheckout, CheckoutResponse, SavedCard } from '@/lib/api'

export const PENDING_CARD_KEY = 'taalimx_pending_card'

// Polls the saved cards until the one the parent just added is confirmed (or ~20s pass).
export async function waitForSavedCard(): Promise<boolean> {
  let pendingId: number | null = null
  try {
    pendingId = Number(sessionStorage.getItem(PENDING_CARD_KEY)) || null
    sessionStorage.removeItem(PENDING_CARD_KEY)
  } catch {}
  const started = Date.now()
  while (Date.now() - started < 20_000) {
    const cards = await api.get<SavedCard[]>('/api/payment-methods').catch(() => [] as SavedCard[])
    if (pendingId ? cards.some(c => c.id === pendingId) : cards.length > 0) return true
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
  return false
}

interface CardProvider {
  id: 'payfast' | 'stripe'
  label: string
}

interface AddCardDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  // Where the provider sends the parent back to after saving the card
  returnPath?: '/parent/payment-methods' | '/parent/onboarding'
}

export default function AddCardDialog({ open, onOpenChange, returnPath = '/parent/payment-methods' }: AddCardDialogProps) {
  const { toast } = useToast()
  const [providers, setProviders] = useState<CardProvider[]>([])
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setLoading(true)
    api.get<CardProvider[]>('/api/payment-methods/providers')
      .then(setProviders)
      .catch(error => toast({ title: 'Error', description: apiError(error, 'Could not load card options'), variant: 'destructive' }))
      .finally(() => setLoading(false))
  }, [open, toast])

  const save = async (provider: CardProvider['id']) => {
    setSubmitting(provider)
    try {
      const response = await api.post<{ paymentMethodId: number; checkout: CheckoutResponse['checkout'] }>(
        '/api/payment-methods',
        { provider, returnPath }
      )
      // Remembered so the return page knows which card to wait for
      try { sessionStorage.setItem(PENDING_CARD_KEY, String(response.paymentMethodId)) } catch {}
      goToCheckout(response.checkout)
    } catch (error) {
      toast({ title: 'Could not add card', description: apiError(error), variant: 'destructive' })
      setSubmitting(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Save a card</DialogTitle>
          <DialogDescription>
            We charge it automatically after each lesson is completed. Nothing is charged now.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          {loading && (
            <div className="flex justify-center py-6">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
          {!loading && providers.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Saving cards isn&apos;t available right now. You can still pay before each lesson.
            </p>
          )}
          {providers.map(provider => (
            <button
              key={provider.id}
              type="button"
              className="group flex w-full items-center gap-3 rounded-xl border bg-card px-4 py-3.5 text-left text-[15px] font-medium transition-colors hover:border-foreground/30 hover:bg-secondary/50 disabled:opacity-50"
              disabled={!!submitting}
              onClick={() => save(provider.id)}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground/70">
                {submitting === provider.id
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : <CreditCard className="h-4 w-4" />}
              </span>
              <span className="flex-1">
                <span className="block">{provider.label}</span>
                <span className="block text-xs font-normal text-muted-foreground">
                  {provider.id === 'payfast' ? 'For teachers who charge in rand (ZAR)' : 'Works with every teacher, in any currency'}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </button>
          ))}
        </div>

        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-px h-4 w-4 shrink-0 text-success" />
          Your card details are stored by the payment provider, never by TaalimX.
        </p>
      </DialogContent>
    </Dialog>
  )
}

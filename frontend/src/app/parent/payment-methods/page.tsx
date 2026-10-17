'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { Loader2, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { Skeleton } from '@/components/motion/Skeleton'
import { EmptyState, PageHeader } from '../_ui'
import AddCardDialog, { waitForSavedCard } from '@/components/AddCardDialog'
import OutstandingBanner from '@/components/OutstandingBanner'
import { api, apiError, cardLabel, SavedCard } from '@/lib/api'
import { withParentAuth } from '@/middleware/withAuth'

function PaymentMethods() {
  const { toast } = useToast()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [cards, setCards] = useState<SavedCard[]>([])
  const [loading, setLoading] = useState(true)
  const [waitingForCard, setWaitingForCard] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [removing, setRemoving] = useState<SavedCard | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const handledReturn = useRef(false)

  const load = useCallback(async () => {
    const data = await api.get<SavedCard[]>('/api/payment-methods')
    setCards(data)
    return data
  }, [])

  useEffect(() => {
    load()
      .catch(error => toast({ title: 'Error', description: apiError(error, 'Could not load your cards'), variant: 'destructive' }))
      .finally(() => setLoading(false))
  }, [load, toast])

  // Back from the provider: the card appears once its confirmation webhook arrives
  useEffect(() => {
    if (handledReturn.current) return
    const saved = searchParams.get('saved')
    const cancelled = searchParams.get('cancelled')
    if (!saved && !cancelled) return
    handledReturn.current = true
    router.replace('/parent/payment-methods')

    if (cancelled) {
      toast({ title: 'No card saved', description: 'You cancelled before the card was saved.' })
      return
    }

    setWaitingForCard(true)
    waitForSavedCard().then(async (saved) => {
      await load().catch(() => null)
      setWaitingForCard(false)
      toast(saved
        ? { title: 'Card saved', description: 'Future lessons will be charged automatically after they finish.' }
        : { title: 'Still confirming your card', description: 'It can take a minute to appear. Refresh this page shortly.' })
    })
  }, [searchParams, router, toast, load])

  const makeDefault = async (card: SavedCard) => {
    setBusy(card.id)
    try {
      await api.post(`/api/payment-methods/${card.id}/default`)
      await load()
    } catch (error) {
      toast({ title: 'Error', description: apiError(error), variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  const remove = async () => {
    if (!removing) return
    setBusy(removing.id)
    try {
      await api.delete(`/api/payment-methods/${removing.id}`)
      await load()
      toast({ title: 'Card removed' })
      setRemoving(null)
    } catch (error) {
      toast({ title: 'Error', description: apiError(error), variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="page max-w-4xl">
      <PageHeader
        title="Payments"
        subtitle="Save a card and we'll charge it automatically after each lesson is completed. Nothing is taken up front."
      />

      <div className="mb-8 empty:hidden">
        <OutstandingBanner actions />
      </div>

      <section>
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-medium">Saved cards</h2>
            <p className="mt-1 text-sm text-muted-foreground">Your default card is charged after each lesson.</p>
          </div>
          {cards.length > 0 && (
            <Button variant="outline" onClick={() => setAddOpen(true)}>
              <Plus /> Add card
            </Button>
          )}
        </div>

        {waitingForCard && (
          <div className="mb-3 flex items-center gap-2.5 rounded-xl bg-info-soft px-4 py-3 text-sm text-info">
            <Loader2 className="h-4 w-4 animate-spin" />
            Confirming your new card with the payment provider…
          </div>
        )}

        {loading ? (
          <Skeleton className="h-24 w-full rounded-2xl" />
        ) : cards.length === 0 ? (
          <EmptyState
            title="No saved cards yet"
            body="Without a card you'll pay before each lesson instead."
            action={<Button onClick={() => setAddOpen(true)}><Plus /> Add a card</Button>}
          />
        ) : (
          <ul className="divide-y rounded-2xl border bg-card shadow-card">
            {cards.map(card => (
              <li key={card.id} className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
                <div className="flex flex-1 items-center gap-4">
                  <span
                    aria-hidden
                    className="flex h-10 w-14 shrink-0 items-end justify-start rounded-md bg-primary p-1.5 text-[9px] font-semibold uppercase tracking-wider text-primary-foreground/90 shadow-card"
                  >
                    {(card.brand || 'card').slice(0, 10)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      <span className="num">{cardLabel(card)}</span>
                      {card.isDefault && <Badge>Default</Badge>}
                    </div>
                    <p className="num text-sm capitalize text-muted-foreground">
                      {card.provider}
                      {card.expMonth && card.expYear ? ` · expires ${String(card.expMonth).padStart(2, '0')}/${card.expYear}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  {!card.isDefault && (
                    <Button size="sm" variant="outline" disabled={busy === card.id} onClick={() => makeDefault(card)}>
                      Make default
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
                    disabled={busy === card.id}
                    onClick={() => setRemoving(card)}
                  >
                    <Trash2 />
                    <span className="sr-only sm:not-sr-only">Remove</span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-px h-4 w-4 shrink-0 text-success" />
          Card details are stored by the payment provider, never by TaalimX. Lessons are held before they start and charged only once the teacher marks them done.
        </p>
      </section>

      <AddCardDialog open={addOpen} onOpenChange={setAddOpen} />

      <Dialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove this card?</DialogTitle>
            <DialogDescription>
              {removing ? cardLabel(removing) : ''} will no longer be charged. Lessons already booked on this
              card will need another card or a payment before they can be paid.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)}>Keep card</Button>
            <Button variant="destructive" onClick={remove} disabled={busy !== null}>
              {busy !== null && <Loader2 className="animate-spin" />}
              Remove card
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default withParentAuth(PaymentMethods)

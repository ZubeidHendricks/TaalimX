'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, CreditCard, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/use-toast'
import PaymentPicker from '@/components/PaymentPicker'
import { api, apiError, OutstandingItem } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import { formatDateTime } from '@/lib/time'

interface OutstandingBannerProps {
  // Full mode shows per-lesson retry / pay buttons; compact mode links to the payment methods page
  actions?: boolean
  // Lets the parent page react (e.g. re-enable booking) once everything is settled
  onChange?: (hasOutstanding: boolean) => void
  refreshKey?: number
}

export default function OutstandingBanner({ actions = false, onChange, refreshKey = 0 }: OutstandingBannerProps) {
  const { toast } = useToast()
  const [items, setItems] = useState<OutstandingItem[]>([])
  const [totals, setTotals] = useState<{ currency: string; total: string }[]>([])
  const [retrying, setRetrying] = useState<number | null>(null)
  const [payItem, setPayItem] = useState<OutstandingItem | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await api.get<{ items: OutstandingItem[]; totals?: { currency: string; total: string }[] }>('/api/payment-methods/outstanding')
      setItems(data.items)
      setTotals(data.totals || [])
      onChange?.(data.items.length > 0)
    } catch {
      // Banner is informational; stay silent if it can't load
    }
  }, [onChange])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  const retry = async (item: OutstandingItem) => {
    setRetrying(item.payment_id)
    try {
      await api.post(`/api/payment-methods/outstanding/${item.payment_id}/retry`)
      toast({ title: 'Payment successful', description: `${formatMoney(item.amount, item.currency)} paid for ${item.subject}.` })
      await load()
    } catch (error) {
      toast({ title: 'Card declined', description: apiError(error, 'The charge did not go through'), variant: 'destructive' })
    } finally {
      setRetrying(null)
    }
  }

  if (items.length === 0) return null

  return (
    <div className="rounded-2xl border border-destructive/20 bg-destructive-soft p-5">
      <div className="flex items-start gap-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-card text-destructive shadow-card">
          <AlertTriangle className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1 space-y-4">
          <div>
            <p className="font-semibold text-foreground">
              {items.length} unpaid lesson{items.length === 1 ? '' : 's'} · <span className="num">{totals.map(t => formatMoney(t.total, t.currency)).join(' + ')}</span>
            </p>
            <p className="mt-1 text-sm leading-relaxed text-foreground/75">
              We couldn&apos;t charge your card after {items.length === 1 ? 'this lesson' : 'these lessons'}. Your
              teacher is paid once it&apos;s settled, and you can book new lessons again after that.
            </p>
          </div>

          {actions ? (
            <ul className="divide-y rounded-xl border bg-card">
              {items.map(item => (
                <li key={item.payment_id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-sm">
                    <p className="font-medium">
                      {item.subject} with {item.teacher_name} · <span className="num">{formatMoney(item.amount, item.currency)}</span>
                    </p>
                    <p className="num text-muted-foreground">
                      {formatDateTime(item.start_time)}
                      {item.last_charge_error ? <span className="text-destructive"> · {item.last_charge_error}</span> : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => retry(item)} disabled={retrying !== null}>
                      {retrying === item.payment_id
                        ? <Loader2 className="animate-spin" />
                        : <CreditCard />}
                      Retry my card
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setPayItem(item)} disabled={retrying !== null}>
                      Pay another way
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Button asChild size="sm" variant="outline">
              <Link href="/parent/payment-methods">Settle unpaid lessons</Link>
            </Button>
          )}
        </div>
      </div>

      <PaymentPicker
        open={!!payItem}
        onOpenChange={(open) => !open && setPayItem(null)}
        classId={payItem?.class_id ?? null}
        amount={payItem?.amount}
        currency={payItem?.currency}
        description={payItem ? `Settle ${payItem.subject} with ${payItem.teacher_name}` : undefined}
      />
    </div>
  )
}

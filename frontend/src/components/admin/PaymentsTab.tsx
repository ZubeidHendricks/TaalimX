'use client'

import { useCallback, useEffect, useState } from 'react'
import { format } from 'date-fns'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { Undo2 } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import { DataTable, EmptyState, FilterSelect, LoadingRow, PROVIDER_LABELS, StatusBadge, Panel } from './shared'

interface AdminPayment {
  id: number
  class_id: number
  amount: string
  currency: string
  platform_fee: string | null
  teacher_amount: string | null
  payment_method: string
  status: string
  payment_date: string | null
  provider_reference: string | null
  created_at: string
  parent_name: string | null
  teacher_name: string
  subject: string
  class_status: string
  earning_status: string | null
  // card-on-file charges (only present if the API includes them)
  last_charge_error?: string | null
  charge_attempts?: number | null
}

export default function PaymentsTab() {
  const { toast } = useToast()
  const [status, setStatus] = useState('all')
  const [provider, setProvider] = useState('all')
  const [refundDue, setRefundDue] = useState(false)
  const [payments, setPayments] = useState<AdminPayment[] | null>(null)
  const [refunding, setRefunding] = useState<AdminPayment | null>(null)
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setPayments(null)
    const params = new URLSearchParams({ limit: '100' })
    if (status !== 'all') params.set('status', status)
    if (provider !== 'all') params.set('provider', provider)
    if (refundDue) params.set('refundDue', 'true')
    try {
      setPayments(await api.get<AdminPayment[]>(`/api/admin/payments?${params}`))
    } catch (error) {
      toast({ title: 'Error', description: apiError(error, 'Failed to load payments'), variant: 'destructive' })
      setPayments([])
    }
  }, [status, provider, refundDue, toast])

  useEffect(() => { load() }, [load])

  const markRefunded = async () => {
    if (!refunding) return
    setBusy(true)
    try {
      await api.post(`/api/admin/payments/${refunding.id}/mark-refunded`, { reference })
      toast({ title: 'Refund recorded' })
      setRefunding(null)
      await load()
    } catch (error) {
      toast({ title: 'Error', description: apiError(error), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const needsRefund = (p: AdminPayment) => p.status === 'completed' && p.earning_status === 'reversed'

  return (
    <Panel>
        <div className="flex flex-wrap items-center gap-3 border-b px-5 py-3.5 sm:px-6">
          <FilterSelect label="Status" value={status} onChange={setStatus} options={[
            { value: 'all', label: 'All' },
            { value: 'completed', label: 'Completed' },
            { value: 'pending', label: 'Pending' },
            { value: 'authorized', label: 'Card hold placed' },
            { value: 'failed', label: 'Failed charges' },
            { value: 'cancelled', label: 'Cancelled' },
            { value: 'refunded', label: 'Refunded' }
          ]} />
          <FilterSelect label="Provider" value={provider} onChange={setProvider} options={[
            { value: 'all', label: 'All' },
            { value: 'payfast', label: 'PayFast' },
            { value: 'stripe', label: 'Stripe' },
            { value: 'paypal', label: 'PayPal' }
          ]} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={refundDue} onChange={e => setRefundDue(e.target.checked)} />
            Refunds due only
          </label>
        </div>

        {!payments ? <LoadingRow /> : payments.length === 0 ? <EmptyState>No payments found.</EmptyState> : (
          <DataTable titleColumn={1} headers={['Date', 'Class', 'Parent → teacher', 'Provider', { label: 'Amount', align: 'right' }, { label: 'Fee', align: 'right' }, { label: 'Teacher', align: 'right' }, 'Status', '']}>
            {payments.map(p => (
              <tr key={p.id} className={needsRefund(p) ? 'bg-destructive-soft/60' : ''}>
                <td className="whitespace-nowrap">{format(new Date(p.payment_date || p.created_at), 'd MMM yyyy, HH:mm')}</td>
                <td>
                  <div className="font-medium">{p.subject}</div>
                  <div className="text-xs text-muted-foreground">Class #{p.class_id} · <StatusBadge status={p.class_status} /></div>
                </td>
                <td>
                  <div>{p.parent_name || '—'}</div>
                  <div className="text-xs text-muted-foreground">to {p.teacher_name}</div>
                </td>
                <td>
                  <div>{PROVIDER_LABELS[p.payment_method] || p.payment_method}</div>
                  {p.provider_reference && <div className="text-xs font-mono text-muted-foreground max-w-[10rem] truncate" title={p.provider_reference}>{p.provider_reference}</div>}
                </td>
                <td className="text-right num">{formatMoney(p.amount, p.currency)}</td>
                <td className="text-right num text-success">{p.platform_fee ? formatMoney(p.platform_fee, p.currency) : '—'}</td>
                <td className="text-right num">{p.teacher_amount ? formatMoney(p.teacher_amount, p.currency) : '—'}</td>
                <td>
                  <StatusBadge status={p.status} />
                  {needsRefund(p) && <div className="mt-1 text-xs font-medium text-destructive">Refund due</div>}
                  {p.status === 'failed' && p.last_charge_error && (
                    <div className="mt-1 text-xs text-destructive max-w-[14rem] truncate" title={p.last_charge_error}>
                      {p.last_charge_error}{p.charge_attempts ? ` (attempt ${p.charge_attempts})` : ''}
                    </div>
                  )}
                </td>
                <td>
                  {needsRefund(p) && (
                    <Button size="sm" variant="outline" onClick={() => { setReference(''); setRefunding(p) }}>
                      <Undo2 className="h-4 w-4 mr-1" /> Mark refunded
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </DataTable>
        )}

      <Dialog open={!!refunding} onOpenChange={open => !open && setRefunding(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record refund</DialogTitle>
            <DialogDescription>
              Refund {refunding && formatMoney(refunding.amount, refunding.currency)} to {refunding?.parent_name} in the {refunding && (PROVIDER_LABELS[refunding.payment_method] || refunding.payment_method)} dashboard first, then record it here.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="refundRef">Refund reference (optional)</Label>
            <Input id="refundRef" value={reference} onChange={e => setReference(e.target.value)} />
          </div>
          <DialogFooter>
            <Button disabled={busy} onClick={markRefunded}>Mark as refunded</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  )
}

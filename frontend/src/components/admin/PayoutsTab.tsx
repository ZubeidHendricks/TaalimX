'use client'

import { useCallback, useEffect, useState } from 'react'
import { format } from 'date-fns'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { AlertTriangle, CheckCircle, Download, Loader2, Play, XCircle } from 'lucide-react'
import { api, apiError, downloadProtectedFile } from '@/lib/api'
import { formatMoney, formatTotals, sumByCurrency } from '@/lib/money'
import { DataTable, EmptyState, FilterSelect, LoadingRow, StatusBadge } from './shared'

interface Balance {
  teacher_id: number
  first_name: string
  last_name: string
  email: string
  bank_name: string | null
  bank_account_number: string | null
  earnings_count: number
  available_amount: string
  currency: string
  has_bank_details: boolean
  stripe_payouts_enabled: boolean
  suggested_method: 'eft' | 'stripe'
}

interface Payout {
  id: number
  teacher_id: number
  teacher_name: string
  bank_name: string | null
  amount: string
  currency: string
  method: 'eft' | 'stripe'
  status: string
  reference: string | null
  failure_reason: string | null
  earnings_count: number
  created_at: string
  processed_at: string | null
}

interface RunResult {
  created: Payout[]
  skipped: Array<{ teacherId: number; reason: string }>
}

type Action = { kind: 'paid' | 'failed'; payout: Payout } | null

export default function PayoutsTab() {
  const { toast } = useToast()
  const [balances, setBalances] = useState<Balance[] | null>(null)
  const [payouts, setPayouts] = useState<Payout[] | null>(null)
  const [statusFilter, setStatusFilter] = useState('pending')
  const [selected, setSelected] = useState<number[]>([])
  const [running, setRunning] = useState(false)
  const [lastRun, setLastRun] = useState<RunResult | null>(null)
  const [action, setAction] = useState<Action>(null)
  const [actionText, setActionText] = useState('')
  const [busy, setBusy] = useState(false)

  const loadBalances = useCallback(async () => {
    try {
      const rows = await api.get<Balance[]>('/api/admin/payouts/balances')
      setBalances(rows)
      setSelected(rows.filter(r => r.has_bank_details || r.stripe_payouts_enabled).map(r => r.teacher_id))
    } catch (error) {
      toast({ title: 'Error', description: apiError(error, 'Failed to load balances'), variant: 'destructive' })
      setBalances([])
    }
  }, [toast])

  const loadPayouts = useCallback(async () => {
    setPayouts(null)
    try {
      const params = new URLSearchParams({ limit: '100' })
      if (statusFilter !== 'all') params.set('status', statusFilter)
      setPayouts(await api.get<Payout[]>(`/api/admin/payouts?${params}`))
    } catch (error) {
      toast({ title: 'Error', description: apiError(error, 'Failed to load payouts'), variant: 'destructive' })
      setPayouts([])
    }
  }, [statusFilter, toast])

  useEffect(() => { loadBalances() }, [loadBalances])
  useEffect(() => { loadPayouts() }, [loadPayouts])

  const nameFor = (teacherId: number) => {
    const b = balances?.find(x => x.teacher_id === teacherId)
    return b ? `${b.first_name} ${b.last_name}` : `Teacher #${teacherId}`
  }

  const runPayouts = async () => {
    if (selected.length === 0) return
    const total = formatTotals(sumByCurrency((balances || []).filter(b => selected.includes(b.teacher_id)), b => b.available_amount, b => b.currency))
    if (!window.confirm(`Create payouts for ${selected.length} teacher(s), totalling ${total}? Each currency is paid out separately.`)) return
    setRunning(true)
    try {
      const result = await api.post<RunResult>('/api/admin/payouts/run', { teacherIds: selected })
      setLastRun(result)
      toast({ title: 'Payout run complete', description: `${result.created.length} created, ${result.skipped.length} skipped` })
      await Promise.all([loadBalances(), loadPayouts()])
    } catch (error) {
      toast({ title: 'Error', description: apiError(error, 'Payout run failed'), variant: 'destructive' })
    } finally {
      setRunning(false)
    }
  }

  const exportCsv = async () => {
    try {
      await downloadProtectedFile('/api/admin/payouts/export', `taalimx-payouts-${format(new Date(), 'yyyy-MM-dd')}.csv`)
    } catch (error) {
      toast({ title: 'Error', description: apiError(error, 'Export failed'), variant: 'destructive' })
    }
  }

  const submitAction = async () => {
    if (!action) return
    setBusy(true)
    try {
      if (action.kind === 'paid') {
        await api.post(`/api/admin/payouts/${action.payout.id}/mark-paid`, { reference: actionText })
        toast({ title: 'Payout marked as paid' })
      } else {
        await api.post(`/api/admin/payouts/${action.payout.id}/mark-failed`, { reason: actionText })
        toast({ title: 'Payout marked as failed', description: 'The earnings are back in the teacher’s available balance.' })
      }
      setAction(null)
      await Promise.all([loadBalances(), loadPayouts()])
    } catch (error) {
      toast({ title: 'Error', description: apiError(error), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const totalAvailable = formatTotals(sumByCurrency(balances || [], b => b.available_amount, b => b.currency))
  const pendingEft = (payouts || []).filter(p => p.method === 'eft' && p.status === 'pending')

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 space-y-0 border-b px-5 py-4 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle className="font-sans text-[15px] font-semibold tracking-normal">Ready to pay out</CardTitle>
            <CardDescription className="mt-0.5 text-[13px]">
              Teacher earnings from completed classes, net of commission. Total {totalAvailable}.
            </CardDescription>
          </div>
          <Button onClick={runPayouts} disabled={running || selected.length === 0}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Run payouts ({selected.length})
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {!balances ? <LoadingRow /> : balances.length === 0 ? <EmptyState>Nothing to pay out right now.</EmptyState> : (
            <DataTable titleColumn={1} headers={[{ label: '', mobileLabel: 'Include in run' }, 'Teacher', 'Method', { label: 'Classes', align: 'right' }, { label: 'Available', align: 'right' }]}>
              {balances.map(b => {
                const payable = b.has_bank_details || b.stripe_payouts_enabled
                return (
                  <tr key={`${b.teacher_id}-${b.currency}`}>
                    <td className="md:w-8">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[hsl(var(--primary))]"
                        disabled={!payable}
                        checked={selected.includes(b.teacher_id)}
                        onChange={e => setSelected(prev => e.target.checked ? [...prev, b.teacher_id] : prev.filter(id => id !== b.teacher_id))}
                      />
                    </td>
                    <td>
                      <div className="font-medium">{b.first_name} {b.last_name}</div>
                      <div className="text-xs text-muted-foreground">{b.email}</div>
                    </td>
                    <td className="text-sm">
                      {b.stripe_payouts_enabled ? 'Stripe (instant)'
                        : b.has_bank_details ? `Bank transfer · ${b.bank_name ?? ''} ${b.bank_account_number ?? ''}`
                        : <span className="flex items-center gap-1 text-warning"><AlertTriangle className="h-4 w-4" /> No bank details</span>}
                    </td>
                    <td className="text-right num">{b.earnings_count}</td>
                    <td className="text-right font-semibold num">{formatMoney(b.available_amount, b.currency)}</td>
                  </tr>
                )
              })}
            </DataTable>
          )}
        </CardContent>
      </Card>

      {lastRun && (lastRun.created.length > 0 || lastRun.skipped.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="font-sans text-[15px] font-semibold tracking-normal">Last payout run</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {lastRun.created.map(p => (
              <div key={p.id} className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-success" />
                Payout #{p.id} · {nameFor(p.teacher_id)} · {formatMoney(p.amount, p.currency)} · {p.method === 'stripe' ? 'sent via Stripe' : 'queued for bank transfer'}
              </div>
            ))}
            {lastRun.skipped.map(s => (
              <div key={s.teacherId} className="flex items-center gap-2 text-warning">
                <AlertTriangle className="h-4 w-4" />
                {nameFor(s.teacherId)}: {s.reason}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-4 space-y-0 border-b px-5 py-4 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle className="font-sans text-[15px] font-semibold tracking-normal">Payouts</CardTitle>
            <CardDescription className="mt-0.5 text-[13px]">
              Export pending bank-transfer payouts, pay them through your bank, then mark each one as paid with the bank reference.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <FilterSelect label="Status" value={statusFilter} onChange={setStatusFilter} options={[
              { value: 'pending', label: 'Pending' },
              { value: 'paid', label: 'Paid' },
              { value: 'failed', label: 'Failed' },
              { value: 'all', label: 'All' }
            ]} />
            <Button variant="outline" onClick={exportCsv} disabled={statusFilter === 'pending' && pendingEft.length === 0}>
              <Download className="h-4 w-4" /> Export bank transfers CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {!payouts ? <LoadingRow /> : payouts.length === 0 ? <EmptyState>No payouts with this status.</EmptyState> : (
            <DataTable titleColumn={2} headers={[{ label: '#', mobileLabel: 'Payout' }, 'Created', 'Teacher', 'Method', { label: 'Classes', align: 'right' }, { label: 'Amount', align: 'right' }, 'Status', 'Reference', '']}>
              {payouts.map(p => (
                <tr key={p.id}>
                  <td className="text-muted-foreground">{p.id}</td>
                  <td className="whitespace-nowrap">{format(new Date(p.created_at), 'd MMM yyyy')}</td>
                  <td className="font-medium">{p.teacher_name}</td>
                  <td>{p.method === 'stripe' ? 'Stripe' : `Bank transfer${p.bank_name ? ` · ${p.bank_name}` : ''}`}</td>
                  <td className="text-right num">{p.earnings_count}</td>
                  <td className="text-right font-semibold num">{formatMoney(p.amount, p.currency)}</td>
                  <td>
                    <StatusBadge status={p.status} />
                    {p.failure_reason && <div className="mt-1 text-xs text-destructive max-w-[12rem] truncate" title={p.failure_reason}>{p.failure_reason}</div>}
                  </td>
                  <td className="font-mono text-xs">{p.reference || '—'}</td>
                  <td>
                    {p.status === 'pending' && p.method === 'eft' && (
                      <div className="flex gap-1">
                        <Button size="sm" variant="outline" onClick={() => { setActionText(''); setAction({ kind: 'paid', payout: p }) }}>
                          <CheckCircle className="h-4 w-4 mr-1" /> Paid
                        </Button>
                        <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive-soft hover:text-destructive" onClick={() => { setActionText(''); setAction({ kind: 'failed', payout: p }) }}>
                          <XCircle className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!action} onOpenChange={open => !open && setAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{action?.kind === 'paid' ? 'Mark payout as paid' : 'Mark payout as failed'}</DialogTitle>
            <DialogDescription>
              Payout #{action?.payout.id} · {action?.payout.teacher_name} · {action && formatMoney(action.payout.amount, action.payout.currency)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="actionText">{action?.kind === 'paid' ? 'Bank reference' : 'Reason'}</Label>
            <Input id="actionText" value={actionText} onChange={e => setActionText(e.target.value)}
              placeholder={action?.kind === 'paid' ? 'e.g. TAALIMX PAYOUT 12' : 'e.g. Account closed'} />
            {action?.kind === 'failed' && (
              <p className="text-xs text-muted-foreground">The earnings go back to the teacher&apos;s available balance for the next run.</p>
            )}
          </div>
          <DialogFooter>
            <Button variant={action?.kind === 'failed' ? 'destructive' : 'default'} disabled={busy} onClick={submitAction}>
              {action?.kind === 'paid' ? 'Confirm paid' : 'Mark failed'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

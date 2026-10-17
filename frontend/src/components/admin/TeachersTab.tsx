'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { format } from 'date-fns'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { CalendarPlus, Check, Eye, Pencil, X } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import { useCurrencies } from '@/lib/useCurrencies'
import { timezoneCity } from '@/lib/time'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DataTable, EmptyState, FilterSelect, LoadingRow, Panel, StatusBadge } from './shared'

interface AdminTeacher {
  id: number
  first_name: string
  last_name: string
  email: string
  phone_number: string
  status: string
  lesson_price: string | null
  currency: string
  timezone: string | null
  subjects: string[] | null
  created_at: string
  stripe_payouts_enabled: boolean
  has_bank_details: boolean
  completed_classes: number
  available_balance: string
  next_interview: string | null
}

type DialogState =
  | { kind: 'interview'; teacher: AdminTeacher }
  | { kind: 'price'; teacher: AdminTeacher }
  | { kind: 'reject'; teacher: AdminTeacher }
  | null

export default function TeachersTab() {
  const { toast } = useToast()
  const [status, setStatus] = useState('pending')
  const [search, setSearch] = useState('')
  const [teachers, setTeachers] = useState<AdminTeacher[] | null>(null)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [interviewDate, setInterviewDate] = useState('')
  const [interviewNotes, setInterviewNotes] = useState('')
  const [price, setPrice] = useState('')
  const [currency, setCurrency] = useState('USD')
  const currencies = useCurrencies()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setTeachers(null)
    try {
      const params = new URLSearchParams()
      if (status !== 'all') params.set('status', status)
      if (search) params.set('search', search)
      setTeachers(await api.get<AdminTeacher[]>(`/api/admin/teachers?${params}`))
    } catch (error) {
      toast({ title: 'Error', description: apiError(error, 'Failed to load teachers'), variant: 'destructive' })
      setTeachers([])
    }
  }, [status, search, toast])

  useEffect(() => { load() }, [load])

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true)
    try {
      await action()
      toast({ title: success })
      setDialog(null)
      await load()
    } catch (error) {
      toast({ title: 'Error', description: apiError(error), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const approve = (t: AdminTeacher) =>
    run(() => api.post(`/api/admin/teachers/${t.id}/approve`), `${t.first_name} ${t.last_name} approved`)

  const openDialog = (next: DialogState) => {
    setInterviewDate('')
    setInterviewNotes('')
    setReason('')
    setPrice(next?.teacher.lesson_price ? String(Number(next.teacher.lesson_price)) : '')
    setCurrency(next?.teacher.currency || 'USD')
    setDialog(next)
  }

  return (
    <Panel>
        <div className="flex flex-wrap items-center gap-3 border-b px-5 py-3.5 sm:px-6">
          <FilterSelect label="Status" value={status} onChange={setStatus} options={[
            { value: 'pending', label: 'Pending review' },
            { value: 'interviewed', label: 'Interviewed' },
            { value: 'approved', label: 'Approved' },
            { value: 'rejected', label: 'Rejected' },
            { value: 'all', label: 'All' }
          ]} />
          <Input className="h-9 max-w-xs rounded-full text-sm" placeholder="Search name or email…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        {!teachers ? <LoadingRow /> : teachers.length === 0 ? <EmptyState>No teachers match these filters.</EmptyState> : (
          <DataTable headers={['Teacher', 'Status', { label: 'Price', align: 'right' }, { label: 'Classes', align: 'right' }, { label: 'Balance', align: 'right' }, 'Payouts', { label: '', align: 'right' }]}>
            {teachers.map(t => (
              <tr key={t.id}>
                <td>
                  <div className="font-medium text-foreground">{t.first_name} {t.last_name}</div>
                  <div className="text-xs text-muted-foreground">{t.email} · joined {format(new Date(t.created_at), 'd MMM yyyy')}{t.timezone ? ` · ${timezoneCity(t.timezone)}` : ''}</div>
                  {t.next_interview && (
                    <div className="mt-1 text-xs font-medium text-info">Interview {format(new Date(t.next_interview), 'EEE d MMM, HH:mm')}</div>
                  )}
                </td>
                <td><StatusBadge status={t.status} /></td>
                <td className="text-right num">{t.lesson_price ? formatMoney(t.lesson_price, t.currency) : <span className="text-muted-foreground">Default · {t.currency}</span>}</td>
                <td className="text-right num">{t.completed_classes}</td>
                <td className="text-right num">{formatMoney(t.available_balance, t.currency)}</td>
                <td className="text-xs">
                  {t.stripe_payouts_enabled ? 'Stripe' : t.has_bank_details ? 'Bank transfer' : <span className="font-medium text-warning">No bank details</span>}
                </td>
                <td>
                  <div className="flex items-center justify-end gap-1">
                    <Button asChild size="sm" variant="outline" title="Review documents">
                      <Link href={`/admin/teachers/${t.id}/review`}><Eye className="h-4 w-4" /> Review</Link>
                    </Button>
                    {(t.status === 'pending' || t.status === 'interviewed') && (
                      <>
                        <Button size="sm" variant="ghost" title="Schedule interview" aria-label="Schedule interview" onClick={() => openDialog({ kind: 'interview', teacher: t })}>
                          <CalendarPlus className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="ghost" className="text-success hover:bg-success-soft hover:text-success" title="Approve" aria-label="Approve" disabled={busy} onClick={() => approve(t)}>
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive-soft hover:text-destructive" title="Reject" aria-label="Reject" onClick={() => openDialog({ kind: 'reject', teacher: t })}>
                          <X className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                    <Button size="sm" variant="ghost" title="Set lesson price" aria-label="Set lesson price" onClick={() => openDialog({ kind: 'price', teacher: t })}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </DataTable>
        )}

      <Dialog open={!!dialog} onOpenChange={open => !open && setDialog(null)}>
        <DialogContent>
          {dialog?.kind === 'interview' && (
            <>
              <DialogHeader>
                <DialogTitle>Schedule interview</DialogTitle>
                <DialogDescription>{dialog.teacher.first_name} {dialog.teacher.last_name} · {dialog.teacher.phone_number}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="interviewDate">Date &amp; time</Label>
                  <Input id="interviewDate" type="datetime-local" value={interviewDate} onChange={e => setInterviewDate(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="interviewNotes">Notes (internal)</Label>
                  <Textarea id="interviewNotes" value={interviewNotes} onChange={e => setInterviewNotes(e.target.value)} />
                </div>
              </div>
              <DialogFooter>
                <Button disabled={busy || !interviewDate} onClick={() => run(
                  () => api.post(`/api/admin/teachers/${dialog.teacher.id}/interviews`, {
                    interviewDate: new Date(interviewDate).toISOString(),
                    notes: interviewNotes
                  }),
                  'Interview scheduled'
                )}>Schedule</Button>
              </DialogFooter>
            </>
          )}

          {dialog?.kind === 'price' && (
            <>
              <DialogHeader>
                <DialogTitle>Lesson price</DialogTitle>
                <DialogDescription>What parents pay per lesson with {dialog.teacher.first_name}. Applies to new bookings only.</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-[1fr_9rem] gap-3">
                <div className="space-y-2">
                  <Label htmlFor="price">Price</Label>
                  <Input id="price" type="number" min="1" step="1" value={price} onChange={e => setPrice(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="teacherCurrency">Currency</Label>
                  <Select value={currency} onValueChange={setCurrency}>
                    <SelectTrigger id="teacherCurrency"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(currencies.some(c => c.code === currency) ? currencies : [{ code: currency, name: currency, providers: [] }, ...currencies])
                        .map(c => <SelectItem key={c.code} value={c.code}>{c.code} · {c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <Button disabled={busy || !(Number(price) > 0)} onClick={() => run(
                  () => api.patch(`/api/admin/teachers/${dialog.teacher.id}`, { lessonPrice: Number(price), currency }),
                  'Price updated'
                )}>Save</Button>
              </DialogFooter>
            </>
          )}

          {dialog?.kind === 'reject' && (
            <>
              <DialogHeader>
                <DialogTitle>Reject application</DialogTitle>
                <DialogDescription>{dialog.teacher.first_name} {dialog.teacher.last_name}</DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                <Label htmlFor="reason">Reason</Label>
                <Textarea id="reason" value={reason} onChange={e => setReason(e.target.value)} />
              </div>
              <DialogFooter>
                <Button variant="destructive" disabled={busy} onClick={() => run(
                  () => api.post(`/api/admin/teachers/${dialog.teacher.id}/reject`, { reason }),
                  'Application rejected'
                )}>Reject</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Panel>
  )
}

'use client'

import { useCallback, useEffect, useState } from 'react'
import { format } from 'date-fns'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { CheckCircle, Loader2, Video } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import { DataTable, EmptyState, FilterSelect, LoadingRow, PROVIDER_LABELS, Panel, StatusBadge } from './shared'

interface AdminClass {
  id: number
  subject: string
  start_time: string
  end_time: string
  status: string
  price_per_lesson: string
  currency: string
  completed_at: string | null
  cancellation_reason: string | null
  billing_mode: 'prepaid' | 'pay_after'
  delivery_mode: 'online' | 'in_person'
  teacher_minutes: number
  student_minutes: number
  teacher_name: string
  student_name: string
  parent_name: string
  payment_status: string | null
  payment_method: string | null
  earning_status: string | null
}

interface AttendanceDetail {
  summary: { teacherMinutes: number; studentMinutes: number; teacherJoinedAt: string | null; studentJoinedAt: string | null }
  sessions: Array<{ role: string; joined_at: string; left_at: string | null; email: string | null }>
}

export default function ClassesTab() {
  const { toast } = useToast()
  const [status, setStatus] = useState('all')
  const [classes, setClasses] = useState<AdminClass[] | null>(null)
  const [attendanceFor, setAttendanceFor] = useState<AdminClass | null>(null)
  const [attendance, setAttendance] = useState<AttendanceDetail | null>(null)
  const [completing, setCompleting] = useState<AdminClass | null>(null)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    setClasses(null)
    const params = new URLSearchParams({ limit: '100' })
    if (status !== 'all') params.set('status', status)
    api.get<AdminClass[]>(`/api/admin/classes?${params}`)
      .then(setClasses)
      .catch(error => {
        toast({ title: 'Error', description: apiError(error, 'Failed to load classes'), variant: 'destructive' })
        setClasses([])
      })
  }, [status, toast])

  useEffect(() => {
    load()
  }, [load])

  const openAttendance = async (c: AdminClass) => {
    setAttendanceFor(c)
    setAttendance(null)
    try {
      setAttendance(await api.get<AttendanceDetail>(`/api/admin/classes/${c.id}/attendance`))
    } catch (error) {
      toast({ title: 'Error', description: apiError(error, 'Failed to load attendance'), variant: 'destructive' })
      setAttendanceFor(null)
    }
  }

  const completeOverride = async () => {
    if (!completing || !reason.trim()) return
    setSaving(true)
    try {
      const result = await api.post(`/api/admin/classes/${completing.id}/complete`, { reason: reason.trim() })
      const charge = result?.charge?.status
      toast({
        title: 'Class marked completed',
        description: charge === 'failed'
          ? "The parent's card was declined; the charge will be retried."
          : result?.earning?.net_amount
            ? `${formatMoney(result.earning.net_amount, result.earning.currency || completing.currency)} released to the teacher.`
            : 'The teacher earning will be released once payment is received.'
      })
      setCompleting(null)
      setReason('')
      load()
    } catch (error) {
      toast({ title: 'Error', description: apiError(error), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Panel>
        <div className="flex flex-wrap items-center gap-3 border-b px-5 py-3.5 sm:px-6">
          <FilterSelect label="Status" value={status} onChange={setStatus} options={[
            { value: 'all', label: 'All' },
            { value: 'scheduled', label: 'Awaiting payment' },
            { value: 'confirmed', label: 'Confirmed / upcoming' },
            { value: 'completed', label: 'Completed' },
            { value: 'cancelled', label: 'Cancelled' }
          ]} />
        </div>
        {!classes ? <LoadingRow /> : classes.length === 0 ? <EmptyState>No classes found.</EmptyState> : (
          <DataTable titleColumn={1} headers={['When', 'Class', 'Teacher', 'Student / parent', { label: 'Price', align: 'right' }, 'Status', 'Payment', 'Attendance', 'Teacher earning', '']}>
            {classes.map(c => {
              const awaitingCompletion = c.status === 'confirmed' && new Date(c.start_time) <= new Date()
              return (
                <tr key={c.id}>
                  <td className="whitespace-nowrap">
                    <div>{format(new Date(c.start_time), 'd MMM yyyy')}</div>
                    <div className="text-xs text-muted-foreground">{format(new Date(c.start_time), 'HH:mm')}–{format(new Date(c.end_time), 'HH:mm')}</div>
                  </td>
                  <td>
                    <div className="font-medium text-foreground">{c.subject}</div>
                    <div className="text-xs text-muted-foreground">
                      #{c.id} · {c.delivery_mode === 'in_person' ? 'In person' : 'Online'}
                    </div>
                  </td>
                  <td>{c.teacher_name}</td>
                  <td>
                    <div>{c.student_name}</div>
                    <div className="text-xs text-muted-foreground">{c.parent_name}</div>
                  </td>
                  <td className="text-right num">{formatMoney(c.price_per_lesson, c.currency)}</td>
                  <td>
                    <StatusBadge status={c.status} />
                    {c.cancellation_reason && <div className="text-xs text-muted-foreground mt-1 max-w-[12rem] truncate" title={c.cancellation_reason}>{c.cancellation_reason}</div>}
                  </td>
                  <td>
                    <StatusBadge status={c.payment_status} />
                    <div className="text-xs text-muted-foreground mt-1">
                      {c.billing_mode === 'pay_after' ? 'Card after class' : 'Prepaid'}
                      {c.payment_method ? ` · ${PROVIDER_LABELS[c.payment_method] || c.payment_method}` : ''}
                    </div>
                  </td>
                  <td className="whitespace-nowrap">
                    {c.delivery_mode === 'in_person' ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <button className="rounded-md text-left text-muted-foreground transition-colors hover:text-foreground hover:underline" onClick={() => openAttendance(c)}>
                        <div className="text-xs">Teacher {c.teacher_minutes ?? 0} min</div>
                        <div className="text-xs">Student {c.student_minutes ?? 0} min</div>
                      </button>
                    )}
                  </td>
                  <td><StatusBadge status={c.earning_status} /></td>
                  <td>
                    {awaitingCompletion && (
                      <Button size="sm" variant="outline" onClick={() => { setCompleting(c); setReason('') }}>
                        <CheckCircle className="h-4 w-4" /> Complete
                      </Button>
                    )}
                  </td>
                </tr>
              )
            })}
          </DataTable>
        )}

      <Dialog open={!!attendanceFor} onOpenChange={(open) => !open && setAttendanceFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Video className="h-5 w-5" /> Classroom attendance</DialogTitle>
            <DialogDescription>
              {attendanceFor ? `${attendanceFor.subject} · ${attendanceFor.teacher_name} with ${attendanceFor.student_name}` : ''}
            </DialogDescription>
          </DialogHeader>
          {!attendance ? <LoadingRow /> : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border bg-secondary/40 p-4">
                  <p className="text-xs text-muted-foreground">Teacher</p>
                  <p className="num mt-1 font-display text-2xl font-medium">{attendance.summary.teacherMinutes} min</p>
                </div>
                <div className="rounded-xl border bg-secondary/40 p-4">
                  <p className="text-xs text-muted-foreground">Student</p>
                  <p className="num mt-1 font-display text-2xl font-medium">{attendance.summary.studentMinutes} min</p>
                </div>
              </div>
              {attendance.sessions.length === 0 ? (
                <EmptyState>Nobody has joined the classroom for this class.</EmptyState>
              ) : (
                <ul className="divide-y rounded-xl border text-sm">
                  {attendance.sessions.map((session, i) => (
                    <li key={i} className="flex items-center justify-between p-3">
                      <span>
                        <Badge variant="outline" className="mr-2 capitalize">{session.role === 'parent' ? 'student' : session.role}</Badge>
                        {session.email || 'Unknown'}
                      </span>
                      <span className="text-muted-foreground num">
                        {format(new Date(session.joined_at), 'HH:mm')}–{session.left_at ? format(new Date(session.left_at), 'HH:mm') : 'now'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!completing} onOpenChange={(open) => !open && !saving && setCompleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark class completed (override)</DialogTitle>
            <DialogDescription>
              Use this when the lesson happened but classroom attendance doesn&apos;t show it (in person, connection
              problems). The teacher&apos;s earning is released and pay-after cards are charged. This is logged.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="override-reason">Reason</Label>
            <Textarea
              id="override-reason"
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="e.g. Teacher and parent confirmed the lesson happened on WhatsApp video"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCompleting(null)} disabled={saving}>Cancel</Button>
            <Button onClick={completeOverride} disabled={saving || !reason.trim()}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Mark completed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  )
}

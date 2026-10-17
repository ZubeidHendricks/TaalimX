'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { Pause, Play, Repeat } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { Skeleton } from '@/components/motion/Skeleton'
import { api, apiError } from '@/lib/api'
import { listItem, spring } from '@/lib/motion'
import { WEEKDAYS, formatDateTime, formatTime, formatWeekday, formatYmd } from '@/lib/time'

export type Series = {
  id: number
  subject: string
  delivery_mode: 'online' | 'in_person'
  weekday: number
  // In the series' timezone (the teacher's)
  start_time_local: string
  timezone?: string
  // First lesson as an ISO instant, for showing the weekly time in the viewer's zone
  anchor_start?: string | null
  duration_minutes: number
  starts_on: string
  ends_on: string | null
  status: 'active' | 'paused' | 'cancelled'
  teacher_name: string
  student_name: string
  next_class_at: string | null
  upcoming_count: number
}

// 'Wednesdays at 03:00' in the viewer's own timezone (the teacher's weekday can differ)
function weeklyWhen(s: Series) {
  const at = s.next_class_at || s.anchor_start
  if (at) return { day: formatWeekday(at), time: formatTime(at) }
  return { day: WEEKDAYS[s.weekday], time: s.start_time_local }
}

const statusBadge: Record<Series['status'], { label: string; variant: 'success' | 'warning' | 'secondary' }> = {
  active: { label: 'Active', variant: 'success' },
  paused: { label: 'Paused', variant: 'warning' },
  cancelled: { label: 'Stopped', variant: 'secondary' }
}

// Weekly lesson series. Parents can pause, resume and stop; teachers see a read-only list.
export default function WeeklyLessonsCard({ role, onChanged }: { role: 'parent' | 'teacher'; onChanged?: () => void }) {
  const { toast } = useToast()
  const [series, setSeries] = useState<Series[] | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const [stopping, setStopping] = useState<Series | null>(null)

  const load = useCallback(async () => {
    try {
      setSeries(await api.get<Series[]>('/api/classes/recurring'))
    } catch {
      setSeries([])
    }
  }, [])

  useEffect(() => { load() }, [load])

  const act = async (s: Series, action: 'pause' | 'resume' | 'cancel') => {
    setBusy(s.id)
    try {
      const result = await api.post(`/api/classes/recurring/${s.id}/${action}`)
      if (action === 'cancel') {
        toast({
          title: 'Weekly lessons stopped',
          description: `${result.cancelledClasses} upcoming lesson${result.cancelledClasses === 1 ? '' : 's'} cancelled. Your card won't be charged for them.`
        })
      } else {
        toast({
          title: action === 'pause' ? 'Weekly lessons paused' : 'Weekly lessons resumed',
          description: action === 'pause' ? 'Lessons already booked stay booked. No new weeks will be added.' : 'We\'ll book the coming weeks again.'
        })
      }
      await load()
      onChanged?.()
    } catch (err) {
      toast({ title: 'Something went wrong', description: apiError(err), variant: 'destructive' })
    } finally {
      setBusy(null)
      setStopping(null)
    }
  }

  if (series === null) {
    return (
      <section className="mb-10">
        <Skeleton className="mb-4 h-6 w-40" />
        <Skeleton className="h-20 w-full rounded-2xl" />
      </section>
    )
  }
  // Teachers without weekly students, and parents who've never booked one, don't need the section
  const visible = series.filter(s => s.status !== 'cancelled' || role === 'parent')
  if (visible.length === 0 && role === 'teacher') return null

  return (
    <section className="mb-10">
      <div className="mb-4">
        <h2 className="text-xl font-medium">Weekly lessons</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {role === 'parent'
            ? 'Booked every week on your saved card, charged after each lesson.'
            : 'Students who booked a regular weekly slot with you.'}
        </p>
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-dashed bg-card/60 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            No weekly lessons yet. When you book with a saved card, tick <span className="font-medium text-foreground">Repeat weekly</span>.
          </p>
          <Button variant="outline" size="sm" asChild className="shrink-0"><Link href="/parent/teachers">Find a teacher</Link></Button>
        </div>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card shadow-card">
          <AnimatePresence initial={false}>
            {visible.map(s => (
              <motion.li key={s.id} layout {...listItem} transition={spring}
                className={`flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:px-6 ${s.status === 'cancelled' ? 'opacity-60' : ''}`}>
                <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary sm:flex" aria-hidden>
                  <Repeat className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{s.subject}</p>
                    <Badge variant={statusBadge[s.status].variant}>{statusBadge[s.status].label}</Badge>
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {role === 'parent' ? `${s.student_name} with ${s.teacher_name}` : s.student_name} · every {weeklyWhen(s).day} at <span className="num">{weeklyWhen(s).time}</span>
                    {s.ends_on ? ` · until ${formatYmd(s.ends_on, { day: 'numeric', month: 'short' })}` : ''}
                  </p>
                  {s.status !== 'cancelled' && (
                    <p className="num mt-1 text-sm">
                      {s.next_class_at
                        ? <>Next <span className="font-medium">{formatDateTime(s.next_class_at)}</span> <span className="text-muted-foreground">· {s.upcoming_count} booked</span></>
                        : <span className="text-muted-foreground">No lessons booked right now</span>}
                    </p>
                  )}
                </div>
                {role === 'parent' && s.status !== 'cancelled' && (
                  <div className="flex gap-2">
                    {s.status === 'active' ? (
                      <Button variant="outline" size="sm" disabled={busy === s.id} onClick={() => act(s, 'pause')}>
                        <Pause /> Pause
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" disabled={busy === s.id} onClick={() => act(s, 'resume')}>
                        <Play /> Resume
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive" disabled={busy === s.id}
                      onClick={() => setStopping(s)}>
                      Stop
                    </Button>
                  </div>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}

      <Dialog open={!!stopping} onOpenChange={open => !open && setStopping(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Stop weekly {stopping?.subject}?</DialogTitle>
            <DialogDescription>
              {stopping && stopping.upcoming_count > 0
                ? `The ${stopping.upcoming_count} upcoming lesson${stopping.upcoming_count === 1 ? '' : 's'} with ${stopping.teacher_name} will be cancelled and ${stopping.teacher_name.split(' ')[0]} will be told. You won't be charged for them.`
                : 'No new lessons will be booked.'}
              {' '}If you just need a break, pause instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            {stopping?.status === 'active' && (
              <Button variant="outline" onClick={() => stopping && act(stopping, 'pause')} disabled={busy !== null}>Pause instead</Button>
            )}
            <Button variant="destructive" onClick={() => stopping && act(stopping, 'cancel')} disabled={busy !== null}>
              {busy !== null ? 'Stopping…' : 'Stop weekly lessons'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

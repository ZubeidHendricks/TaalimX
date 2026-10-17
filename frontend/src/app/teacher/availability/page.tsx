'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarOff, Copy, Globe2, Info, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/components/ui/use-toast'
import { SkeletonRows } from '@/components/motion/Skeleton'
import { withAuth } from '@/contexts/AuthContext'
import { api, apiError, apiErrorCode } from '@/lib/api'
import { easeOut, listItem, spring } from '@/lib/motion'
import { WEEKDAYS, WEEK_ORDER, allTimezones, deviceTimezone, formatDateTime, minutesOf, timezoneLabel, ymdLocal, zonedToIso } from '@/lib/time'
import { cn } from '@/lib/utils'

type Window = { weekday: number; start: string; end: string }
type TimeOff = { id: number; starts_at: string; ends_at: string; reason: string | null }
type AvailabilityResponse = { timezone: string; usingDefault: boolean; windows: Window[]; timeOff: TimeOff[] }
type Clash = { id: number; subject: string; start_time: string }

// Local editing keeps a stable key per window so list animations track the right row
type EditableWindow = Window & { key: string }
let keySeq = 0
const withKey = (w: Window): EditableWindow => ({ ...w, key: `w${++keySeq}` })

function validateDay(windows: EditableWindow[]): string | null {
  const sorted = [...windows].sort((a, b) => minutesOf(a.start) - minutesOf(b.start))
  for (const w of sorted) {
    if (!w.start || !w.end) return 'Fill in both times'
    if (minutesOf(w.end) <= minutesOf(w.start)) return 'Each block must end after it starts'
  }
  for (let i = 1; i < sorted.length; i++) {
    if (minutesOf(sorted[i].start) < minutesOf(sorted[i - 1].end)) return 'Two blocks overlap'
  }
  return null
}

function TeacherAvailability() {
  const { toast } = useToast()
  const [loaded, setLoaded] = useState<AvailabilityResponse | null>(null)
  const [windows, setWindows] = useState<EditableWindow[]>([])
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  // Hours are wall-clock times in this IANA zone (the teacher's own)
  const [timezone, setTimezone] = useState(deviceTimezone())
  const [tzInput, setTzInput] = useState('')
  const zones = useMemo(() => allTimezones(), [])

  const [timeOff, setTimeOff] = useState<TimeOff[]>([])
  const today = ymdLocal()
  const [offForm, setOffForm] = useState({ fromDate: today, fromTime: '00:00', toDate: today, toTime: '23:59', reason: '' })
  const [addingOff, setAddingOff] = useState(false)
  const [clashes, setClashes] = useState<Clash[] | null>(null)

  const apply = (data: AvailabilityResponse) => {
    setLoaded(data)
    // Default hours aren't saved anywhere: start the editor with them so teachers can adjust
    setWindows(data.windows.map(withKey))
    setTimeOff(data.timeOff)
    // Never saved: start in the device's zone and offer to save the defaults as they are
    const tz = data.usingDefault ? deviceTimezone() : data.timezone
    setTimezone(tz)
    setTzInput(tz)
    setDirty(data.usingDefault)
  }

  const pickTimezone = (value: string) => {
    setTzInput(value)
    if (zones.includes(value) && value !== timezone) {
      setTimezone(value)
      setDirty(true)
    }
  }

  useEffect(() => {
    api.get<AvailabilityResponse>('/api/teachers/availability')
      .then(apply)
      .catch(err => toast({ title: 'Couldn’t load your hours', description: apiError(err, 'Please refresh the page.'), variant: 'destructive' }))
  }, [toast])

  const byDay = useMemo(() => {
    const map: Record<number, EditableWindow[]> = {}
    for (const d of WEEK_ORDER) map[d] = []
    for (const w of windows) map[w.weekday].push(w)
    for (const d of WEEK_ORDER) map[d].sort((a, b) => minutesOf(a.start) - minutesOf(b.start))
    return map
  }, [windows])

  const errors = useMemo(() => {
    const out: Record<number, string | null> = {}
    for (const d of WEEK_ORDER) out[d] = validateDay(byDay[d])
    return out
  }, [byDay])
  const hasErrors = Object.values(errors).some(Boolean)
  const totalHours = windows.reduce((sum, w) => sum + Math.max(0, minutesOf(w.end) - minutesOf(w.start)), 0) / 60

  const change = (next: EditableWindow[]) => {
    setWindows(next)
    setDirty(true)
  }

  const addWindow = (weekday: number) => {
    const day = byDay[weekday]
    const last = day[day.length - 1]
    // Suggest the next free block after the last one, else a typical after-school block
    const startMin = last ? Math.min(minutesOf(last.end) + 60, 22 * 60) : 15 * 60
    const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
    change([...windows, withKey({ weekday, start: fmt(startMin), end: fmt(Math.min(startMin + 120, 23 * 60 + 59)) })])
  }

  const toggleDay = (weekday: number, on: boolean) => {
    if (on) addWindow(weekday)
    else change(windows.filter(w => w.weekday !== weekday))
  }

  const updateWindow = (key: string, patch: Partial<Window>) =>
    change(windows.map(w => (w.key === key ? { ...w, ...patch } : w)))

  const removeWindow = (key: string) => change(windows.filter(w => w.key !== key))

  const copyToWeekdays = (fromDay: number) => {
    const source = byDay[fromDay]
    const weekdays = [1, 2, 3, 4, 5].filter(d => d !== fromDay)
    change([
      ...windows.filter(w => !weekdays.includes(w.weekday)),
      ...weekdays.flatMap(d => source.map(w => withKey({ weekday: d, start: w.start, end: w.end })))
    ])
    toast({ title: 'Copied', description: `${WEEKDAYS[fromDay]}'s hours copied to the other weekdays. Remember to save.` })
  }

  const save = async () => {
    if (hasErrors) return
    setSaving(true)
    try {
      const data = await api.put<AvailabilityResponse>('/api/teachers/availability', {
        windows: windows.map(({ weekday, start, end }) => ({ weekday, start, end })),
        timezone
      })
      apply(data)
      toast({ title: 'Hours saved', description: 'Parents can now book you in these times.' })
    } catch (err) {
      toast({ title: 'Not saved', description: apiError(err), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const addTimeOff = async (e: React.FormEvent) => {
    e.preventDefault()
    setAddingOff(true)
    setClashes(null)
    try {
      const row = await api.post<TimeOff>('/api/teachers/time-off', {
        startsAt: zonedToIso(offForm.fromDate, offForm.fromTime, timezone),
        endsAt: zonedToIso(offForm.toDate, offForm.toTime, timezone),
        reason: offForm.reason || null
      })
      setTimeOff(prev => [...prev, row].sort((a, b) => a.starts_at.localeCompare(b.starts_at)))
      setOffForm(f => ({ ...f, reason: '' }))
      toast({ title: 'Time off added', description: 'Parents won\'t be able to book you then.' })
    } catch (err: any) {
      if (apiErrorCode(err) === 'CLASSES_BOOKED') setClashes(err.response.data.classes || [])
      else toast({ title: 'Not added', description: apiError(err), variant: 'destructive' })
    } finally {
      setAddingOff(false)
    }
  }

  const removeTimeOff = async (id: number) => {
    const previous = timeOff
    setTimeOff(prev => prev.filter(t => t.id !== id))
    try {
      await api.delete(`/api/teachers/time-off/${id}`)
    } catch (err) {
      setTimeOff(previous)
      toast({ title: 'Not removed', description: apiError(err), variant: 'destructive' })
    }
  }

  if (!loaded) {
    return (
      <div className="page max-w-3xl">
        <div className="skeleton mb-3 h-10 w-72 rounded-lg" />
        <div className="skeleton mb-8 h-5 w-80 max-w-full rounded-md" />
        <SkeletonRows rows={7} />
      </div>
    )
  }

  const timeField =
    'h-9 w-[5.5rem] rounded-full border-0 bg-transparent px-2 text-center text-sm font-medium tabular-nums shadow-none hover:bg-secondary focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-primary/20'

  return (
    <div className="page max-w-3xl pb-32">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Teaching hours</h1>
          <p className="page-subtitle">Parents can only book lessons inside these times.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground">
          <Globe2 className="h-3.5 w-3.5" /> {timezoneLabel(timezone)}
        </span>
      </div>

      <section className="mt-8 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-medium">Your time zone</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Your hours are in {timezoneLabel(timezone)}. Parents see them converted to their own time.
            </p>
          </div>
          <div className="w-full space-y-1.5 sm:w-72">
            <Label htmlFor="timezone" className="sr-only">Time zone</Label>
            <Input
              id="timezone"
              list="timezones"
              autoComplete="off"
              spellCheck={false}
              placeholder="Search, e.g. Cairo"
              value={tzInput}
              onChange={e => pickTimezone(e.target.value)}
              onBlur={() => !zones.includes(tzInput) && setTzInput(timezone)}
              aria-invalid={tzInput !== '' && !zones.includes(tzInput)}
            />
            <datalist id="timezones">
              {zones.map(z => <option key={z} value={z} />)}
            </datalist>
          </div>
        </div>
        {timezone !== deviceTimezone() && (
          <p className="mt-3 text-sm text-muted-foreground">
            This device is set to {timezoneLabel(deviceTimezone())}.{' '}
            <button type="button" className="font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => pickTimezone(deviceTimezone())}>
              Use that instead
            </button>
          </p>
        )}
        {loaded.timezone !== timezone && !loaded.usingDefault && (
          <p className="mt-3 rounded-xl bg-warning-soft px-4 py-3 text-sm text-foreground/80">
            Your hours will be read as {timezoneLabel(timezone)} once you save. Lessons already booked keep their time.
          </p>
        )}
      </section>

      {loaded.usingDefault && (
        <div className="mt-8 flex items-start gap-3 rounded-2xl border border-warning/20 bg-warning-soft p-4 text-[15px]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <p className="text-foreground/80">
            You haven&apos;t set your hours yet, so parents currently see the platform default below. Change them to
            when you actually teach, then save.
          </p>
        </div>
      )}

      <section className="mt-8 overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="flex items-start justify-between gap-4 border-b px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-xl font-medium">Weekly hours</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Lessons already booked stay as they are.</p>
          </div>
          <span className="num shrink-0 rounded-full bg-secondary px-3 py-1 text-sm font-medium">
            {totalHours.toFixed(totalHours % 1 ? 1 : 0)} h / week
          </span>
        </div>
        <div className="divide-y">
          {WEEK_ORDER.map(day => {
            const list = byDay[day]
            const on = list.length > 0
            return (
              <motion.div key={day} layout="position" transition={spring} className={cn('px-5 py-4 sm:px-6', !on && 'bg-background/40')}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div className="flex w-40 shrink-0 items-center gap-3 sm:pt-1.5">
                    <Switch id={`day-${day}`} checked={on} onCheckedChange={v => toggleDay(day, v)} />
                    <Label htmlFor={`day-${day}`} className={cn('text-[15px] font-medium', !on && 'text-muted-foreground')}>
                      {WEEKDAYS[day]}
                    </Label>
                  </div>
                  <div className="flex-1">
                    {!on && <p className="text-sm text-muted-foreground sm:pt-2">Not teaching</p>}
                    <div className="flex flex-wrap gap-2">
                      <AnimatePresence initial={false}>
                        {list.map(w => (
                          <motion.div
                            key={w.key}
                            layout
                            {...listItem}
                            transition={spring}
                            className={cn(
                              'flex items-center rounded-full border bg-background py-0.5 pl-1 pr-0.5',
                              errors[day] ? 'border-destructive/50' : 'border-border'
                            )}
                          >
                            <Input type="time" step={900} aria-label={`${WEEKDAYS[day]} start`} value={w.start}
                              onChange={e => updateWindow(w.key, { start: e.target.value })} className={timeField} />
                            <span className="text-muted-foreground" aria-hidden>–</span>
                            <Input type="time" step={900} aria-label={`${WEEKDAYS[day]} end`} value={w.end}
                              onChange={e => updateWindow(w.key, { end: e.target.value })} className={timeField} />
                            <button
                              type="button"
                              aria-label="Remove these hours"
                              onClick={() => removeWindow(w.key)}
                              className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive-soft hover:text-destructive"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                      {on && (
                        <button
                          type="button"
                          onClick={() => addWindow(day)}
                          className="flex h-10 items-center gap-1 rounded-full border border-dashed px-3.5 text-sm font-medium text-primary transition-colors hover:border-primary/40 hover:bg-primary-soft"
                        >
                          <Plus className="h-4 w-4" /> Add
                        </button>
                      )}
                    </div>
                    {errors[day] && <p className="mt-2 text-sm text-destructive">{errors[day]}</p>}
                    {on && day >= 1 && day <= 5 && (
                      <button
                        type="button"
                        onClick={() => copyToWeekdays(day)}
                        className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                      >
                        <Copy className="h-3 w-3" /> Copy to Mon–Fri
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            )
          })}
        </div>
      </section>

      <section className="mt-10">
        <div className="flex items-center gap-2.5">
          <CalendarOff className="h-5 w-5 text-muted-foreground" />
          <h2 className="text-2xl font-medium">Time off</h2>
        </div>
        <p className="mt-1 text-[15px] text-muted-foreground">Holidays, Eid, travel. Parents can&apos;t book you during these periods. Times are in {timezoneLabel(timezone)}.</p>

        {timeOff.length > 0 && (
          <ul className="mt-5 divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
            <AnimatePresence initial={false}>
              {timeOff.map(t => (
                <motion.li key={t.id} layout {...listItem} transition={spring}
                  className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="num text-sm font-medium">{formatDateTime(t.starts_at, timezone)} <span className="text-muted-foreground">→</span> {formatDateTime(t.ends_at, timezone)}</p>
                    {t.reason && <p className="truncate text-sm text-muted-foreground">{t.reason}</p>}
                  </div>
                  <Button variant="ghost" size="icon" aria-label="Remove time off" onClick={() => removeTimeOff(t.id)}
                    className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}

        <form onSubmit={addTimeOff} className="mt-5 grid gap-4 rounded-2xl border bg-card p-5 shadow-card sm:grid-cols-2 sm:p-6">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">From</Label>
            <div className="flex gap-2">
              <Input type="date" min={today} value={offForm.fromDate}
                onChange={e => setOffForm(f => ({ ...f, fromDate: e.target.value, toDate: f.toDate < e.target.value ? e.target.value : f.toDate }))} required />
              <Input type="time" className="w-28 shrink-0" value={offForm.fromTime} onChange={e => setOffForm(f => ({ ...f, fromTime: e.target.value }))} required />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Until</Label>
            <div className="flex gap-2">
              <Input type="date" min={offForm.fromDate} value={offForm.toDate} onChange={e => setOffForm(f => ({ ...f, toDate: e.target.value }))} required />
              <Input type="time" className="w-28 shrink-0" value={offForm.toTime} onChange={e => setOffForm(f => ({ ...f, toTime: e.target.value }))} required />
            </div>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="reason" className="text-xs text-muted-foreground">Reason (optional, only you and admins see it)</Label>
            <Input id="reason" maxLength={200} placeholder="e.g. Umrah" value={offForm.reason}
              onChange={e => setOffForm(f => ({ ...f, reason: e.target.value }))} />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" variant="outline" disabled={addingOff}>
              {addingOff ? 'Checking your lessons…' : 'Add time off'}
            </Button>
          </div>
        </form>

        <AnimatePresence>
          {clashes && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={easeOut}
              className="mt-4 rounded-2xl border border-warning/20 bg-warning-soft p-5 text-sm">
              <p className="font-semibold">You have {clashes.length} lesson{clashes.length === 1 ? '' : 's'} booked then</p>
              <p className="mt-1 text-foreground/75">Cancel them first so the parents are told, then add your time off.</p>
              <ul className="num mt-3 space-y-1 text-foreground/80">
                {clashes.map(c => <li key={c.id}>{c.subject} · {formatDateTime(c.start_time, timezone)}</li>)}
              </ul>
              <Button size="sm" variant="outline" className="mt-4" asChild>
                <Link href="/teacher/classes">Go to my lessons</Link>
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Sticky save bar: the one primary action on this page */}
      <AnimatePresence>
        {dirty && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={spring}
            className="fixed inset-x-0 bottom-4 z-40 px-4"
          >
            <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-full border bg-card/95 py-2 pl-5 pr-2 shadow-pop backdrop-blur">
              <p className={cn('text-sm', hasErrors ? 'text-destructive' : 'text-muted-foreground')}>
                {hasErrors ? 'Fix the highlighted days to save.' : 'Unsaved changes'}
              </p>
              <div className="flex gap-1">
                <Button variant="ghost" onClick={() => apply(loaded)} disabled={saving}>Discard</Button>
                <Button onClick={save} disabled={saving || hasErrors}>
                  {saving ? 'Saving…' : 'Save hours'}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default withAuth(TeacherAvailability, ['teacher'])

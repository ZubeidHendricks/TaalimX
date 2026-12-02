'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  AlertTriangle, BadgeCheck, CalendarPlus, CalendarX, CheckCircle2, CreditCard, KeyRound, Landmark,
  LogIn, RefreshCw, Repeat, Search, Settings, ShieldAlert, UserPlus, Users, X
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/use-toast'
import { api, apiError } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import { cn } from '@/lib/utils'
import { EmptyState, FilterSelect, KpiRow, LoadingRow, Panel, StatTile } from './shared'

export interface ActivityItem {
  at: string
  kind: string
  user_id: number | null
  data: Record<string, any>
  name: string | null
  email: string | null
  role: string | null
}

interface Stats {
  days: number
  kpis: {
    active_today: number; active_7d: number; active_30d: number; total_users: number
    parent_signups_7d: number; teacher_signups_7d: number; signups_prev_7d: number
    bookings_7d: number; bookings_prev_7d: number; cancellations_7d: number; completed_7d: number
    children_7d: number; failed_logins_24h: number; failed_payments_open: number
  }
  daily: Array<{ day: string; signups: number; bookings: number; completed: number; cancelled: number; signed_in: number }>
  apps: Array<{ app: string; logins: number; people: number }>
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const when = (iso?: string) => (iso ? format(new Date(iso), 'EEE d MMM, HH:mm') : '')
const minuteToTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const money = (d: Record<string, any>) => (d.amount != null ? formatMoney(d.amount, d.currency || 'ZAR') : '')
const humanize = (kind: string) => kind.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger'
const TONES: Record<Tone, string> = {
  neutral: 'bg-secondary text-muted-foreground',
  primary: 'bg-primary/10 text-primary',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-destructive-soft text-destructive',
}

// One readable sentence per event, plus an optional second line of detail
function describe(item: ActivityItem): { icon: LucideIcon; tone: Tone; text: string; detail?: string } {
  const d = item.data || {}
  const who = item.name || 'TaalimX'
  switch (item.kind) {
    case 'signup':
      return { icon: UserPlus, tone: 'primary', text: `${who} signed up as a ${d.role}` }
    case 'child_added':
      return { icon: Users, tone: 'primary', text: `${who} added a child, ${d.child}` }
    case 'booked':
      return { icon: CalendarPlus, tone: 'success', text: `${who} booked ${d.subject} for ${d.child} with ${d.teacher}`,
        detail: `${when(d.start)} · ${d.mode === 'in_person' ? 'In person' : 'Online'}` }
    case 'booked_weekly':
      return { icon: Repeat, tone: 'success', text: `${who} booked weekly ${d.subject} for ${d.child} with ${d.teacher}`,
        detail: `${WEEKDAYS[d.weekday] ?? ''}s at ${minuteToTime(d.startMinute ?? 0)}, from ${d.startsOn ? format(new Date(d.startsOn), 'd MMM') : ''}` }
    case 'cancelled':
      return { icon: CalendarX, tone: 'neutral', text: `${d.subject} for ${d.child} with ${d.teacher} was cancelled`,
        detail: [when(d.start), d.reason].filter(Boolean).join(' · ') }
    case 'series_cancelled':
      return { icon: CalendarX, tone: 'neutral', text: `${who} stopped weekly lessons`,
        detail: d.cancelledClasses ? `${d.cancelledClasses} upcoming classes cancelled` : undefined }
    case 'series_occurrence_skipped':
      return { icon: CalendarX, tone: 'warning', text: 'A weekly class could not be booked', detail: d.reason || d.error }
    case 'completed':
      return { icon: CheckCircle2, tone: 'success', text: `${who} completed ${d.subject} with ${d.child}` }
    case 'paid':
      return { icon: CreditCard, tone: 'success', text: `${who} paid ${money(d)}`, detail: d.classId ? `Class #${d.classId}` : undefined }
    case 'charge_failed':
    case 'card_hold_failed':
      return { icon: AlertTriangle, tone: 'danger', text: `${item.kind === 'card_hold_failed' ? 'Card hold' : 'Card charge'} failed${item.name ? ` for ${item.name}` : ''}`,
        detail: d.error || d.message || (d.classId ? `Class #${d.classId}` : undefined) }
    case 'refund_due':
      return { icon: AlertTriangle, tone: 'warning', text: 'A refund is due', detail: d.reason || (d.classId ? `Class #${d.classId}` : undefined) }
    case 'refunded':
      return { icon: CreditCard, tone: 'neutral', text: `${who} was refunded ${money(d)}` }
    case 'payout_paid':
      return { icon: Landmark, tone: 'success', text: `${who} was paid out ${money(d)}` }
    case 'payout_failed':
      return { icon: Landmark, tone: 'danger', text: `Payout to ${who} failed`, detail: d.reason }
    case 'payout_details_updated':
      return { icon: Landmark, tone: 'neutral', text: `${who} changed their payout details` }
    case 'login':
      return { icon: LogIn, tone: 'neutral', text: `${who} signed in`, detail: d.app }
    case 'login_failed':
      return { icon: ShieldAlert, tone: 'warning', text: `Wrong password for ${who}`, detail: [d.app, d.ip].filter(Boolean).join(' · ') }
    case 'teacher_updated':
      return { icon: BadgeCheck, tone: 'primary', text: `Admin updated a teacher${d.status ? ` to ${d.status}` : ''}` }
    case 'class_completed_by_admin':
      return { icon: CheckCircle2, tone: 'warning', text: 'Admin marked a class completed', detail: d.reason }
    case 'settings_updated':
      return { icon: Settings, tone: 'neutral', text: 'Admin changed platform settings' }
    case 'payout_created':
    case 'payouts_exported':
      return { icon: Landmark, tone: 'neutral', text: `Admin: ${humanize(item.kind).toLowerCase()}` }
    default:
      return { icon: KeyRound, tone: 'neutral', text: `${humanize(item.kind)}${item.name ? ` · ${item.name}` : ''}` }
  }
}

const GROUP_OPTIONS = [
  { value: 'all', label: 'Everything' },
  { value: 'accounts', label: 'Sign-ups & children' },
  { value: 'logins', label: 'Sign-ins' },
  { value: 'classes', label: 'Bookings & classes' },
  { value: 'money', label: 'Payments & payouts' },
  { value: 'admin', label: 'Admin actions' },
]

/** Activity list; used on the Activity tab and for one person in the People tab. */
export function ActivityFeed({ userId, group = 'all', q = '', onSelectPerson, refreshKey = 0 }: {
  userId?: number
  group?: string
  q?: string
  onSelectPerson?: (item: ActivityItem) => void
  refreshKey?: number
}) {
  const { toast } = useToast()
  const [items, setItems] = useState<ActivityItem[] | null>(null)
  const [nextBefore, setNextBefore] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  const fetchPage = useCallback(async (before?: string) => {
    const params = new URLSearchParams({ limit: '50' })
    if (group !== 'all') params.set('group', group)
    if (userId) params.set('userId', String(userId))
    if (q.trim()) params.set('q', q.trim())
    if (before) params.set('before', before)
    return api.get<{ items: ActivityItem[]; nextBefore: string | null }>(`/api/admin/activity?${params}`)
  }, [group, userId, q])

  useEffect(() => {
    let cancelled = false
    setItems(null)
    fetchPage()
      .then(r => { if (!cancelled) { setItems(r.items); setNextBefore(r.nextBefore) } })
      .catch(error => {
        if (cancelled) return
        toast({ title: 'Error', description: apiError(error, 'Failed to load activity'), variant: 'destructive' })
        setItems([])
      })
    return () => { cancelled = true }
  }, [fetchPage, refreshKey, toast])

  const loadMore = async () => {
    if (!nextBefore) return
    setLoadingMore(true)
    try {
      const r = await fetchPage(nextBefore)
      setItems(prev => [...(prev || []), ...r.items])
      setNextBefore(r.nextBefore)
    } catch (error) {
      toast({ title: 'Error', description: apiError(error), variant: 'destructive' })
    } finally {
      setLoadingMore(false)
    }
  }

  if (!items) return <LoadingRow />
  if (items.length === 0) return <EmptyState>No activity found.</EmptyState>

  // Group by day so a long list stays scannable
  let lastDay = ''
  return (
    <div>
      <ul>
        {items.map((item, i) => {
          const day = format(new Date(item.at), 'EEEE d MMMM yyyy')
          const header = day !== lastDay
          lastDay = day
          const { icon: Icon, tone, text, detail } = describe(item)
          return (
            <li key={`${item.at}-${item.kind}-${i}`}>
              {header && (
                <p className="border-b bg-secondary/40 px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground sm:px-6">{day}</p>
              )}
              <div className="flex items-start gap-3 border-b px-5 py-3 last:border-0 sm:px-6">
                <span className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full', TONES[tone])}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-snug">{text}</p>
                  {detail && <p className="mt-0.5 truncate text-xs text-muted-foreground" title={detail}>{detail}</p>}
                  {!userId && item.user_id && onSelectPerson && (
                    <button className="mt-1 text-xs font-medium text-primary hover:underline" onClick={() => onSelectPerson(item)}>
                      All activity for {item.name || item.email}
                    </button>
                  )}
                </div>
                <time className="num shrink-0 text-xs text-muted-foreground" dateTime={item.at} title={format(new Date(item.at), 'd MMM yyyy, HH:mm:ss')}>
                  {format(new Date(item.at), 'HH:mm')}
                </time>
              </div>
            </li>
          )
        })}
      </ul>
      {nextBefore && (
        <div className="border-t p-4 text-center">
          <Button variant="outline" size="sm" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? 'Loading…' : 'Show older activity'}
          </Button>
        </div>
      )}
    </div>
  )
}

const change = (now: number, prev: number) => {
  if (!prev) return now ? 'New this week' : 'None the week before'
  const pct = Math.round(((now - prev) / prev) * 100)
  return `${pct >= 0 ? '+' : ''}${pct}% on the week before`
}

export default function ActivityTab() {
  const { toast } = useToast()
  const [stats, setStats] = useState<Stats | null>(null)
  const [group, setGroup] = useState('all')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [person, setPerson] = useState<{ id: number; name: string } | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const debounce = useRef<ReturnType<typeof setTimeout>>()

  const loadStats = useCallback(() => {
    api.get<Stats>('/api/admin/activity/stats')
      .then(s => { setStats(s); setUpdatedAt(new Date()) })
      .catch(error => toast({ title: 'Error', description: apiError(error, 'Failed to load activity'), variant: 'destructive' }))
  }, [toast])

  useEffect(() => { loadStats() }, [loadStats])

  // Keep the page live while it's open: refresh every minute
  useEffect(() => {
    const t = setInterval(() => { loadStats(); setRefreshKey(k => k + 1) }, 60_000)
    return () => clearInterval(t)
  }, [loadStats])

  const onSearch = (value: string) => {
    setSearch(value)
    clearTimeout(debounce.current)
    debounce.current = setTimeout(() => setQ(value), 350)
  }

  const primary = useMemo(() => {
    if (typeof window === 'undefined') return '#14523f'
    const v = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()
    return v ? `hsl(${v.split(' ').join(', ')})` : '#14523f'
  }, [])
  const primaryFaint = primary.replace('hsl(', 'hsla(').replace(')', ', 0.25)')

  const chart = (stats?.daily || []).map(d => ({
    day: format(new Date(`${d.day}T12:00:00`), 'd MMM'),
    Bookings: d.bookings,
    'Sign-ups': d.signups,
    'Signed in': d.signed_in,
  }))
  const k = stats?.kpis
  const totalLogins = (stats?.apps || []).reduce((sum, a) => sum + a.logins, 0)

  return (
    <div className="space-y-6">
      {!k ? <LoadingRow /> : (
        <>
          <KpiRow>
            <StatTile label="Active today" value={k.active_today} tone="positive"
              hint={`${k.active_7d} this week · ${k.active_30d} this month · ${k.total_users} accounts`} />
            <StatTile label="New sign-ups, 7 days" value={k.parent_signups_7d + k.teacher_signups_7d}
              hint={`${k.parent_signups_7d} parents · ${k.teacher_signups_7d} teachers · ${change(k.parent_signups_7d + k.teacher_signups_7d, k.signups_prev_7d)}`} />
            <StatTile label="Bookings, 7 days" value={k.bookings_7d}
              hint={`${change(k.bookings_7d, k.bookings_prev_7d)} · ${k.completed_7d} completed · ${k.cancellations_7d} cancelled`} />
            <StatTile label="Needs a look" value={k.failed_logins_24h + k.failed_payments_open}
              tone={k.failed_logins_24h + k.failed_payments_open > 0 ? 'warning' : 'default'}
              hint={`${k.failed_logins_24h} wrong-password attempts today · ${k.failed_payments_open} failed card charges`} />
          </KpiRow>

          <div className="grid gap-6 lg:grid-cols-3">
            <Panel className="lg:col-span-2" title={`Last ${stats!.days} days`} description="Bookings, sign-ups and people signing in each day" flush={false}>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chart} margin={{ left: -20, right: 8, top: 8 }} barGap={2}>
                    <CartesianGrid stroke="#e7e1d6" vertical={false} />
                    <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: '#6f675c', fontSize: 11 }} interval="preserveStartEnd" minTickGap={24} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#6f675c', fontSize: 11 }} />
                    <Tooltip cursor={{ fill: '#efe9df', opacity: 0.6 }}
                      contentStyle={{ borderRadius: 12, border: '1px solid #e7e1d6', boxShadow: '0 12px 32px -12px rgba(0,0,0,0.18)', fontSize: 13 }} />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                    <Bar dataKey="Signed in" fill="#d9cfbf" radius={[4, 4, 0, 0]} maxBarSize={14} />
                    <Bar dataKey="Sign-ups" fill={primaryFaint} radius={[4, 4, 0, 0]} maxBarSize={14} />
                    <Bar dataKey="Bookings" fill={primary} radius={[4, 4, 0, 0]} maxBarSize={14} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Where people sign in" description={`Last ${stats!.days} days`} flush={false}>
              {totalLogins === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No sign-ins recorded yet. Sign-ins are tracked from now on.
                </p>
              ) : (
                <ul className="space-y-4 text-sm">
                  {stats!.apps.map(a => (
                    <li key={a.app}>
                      <div className="flex items-center justify-between">
                        <span>{a.app}</span>
                        <span className="num text-muted-foreground">{a.people} people · {a.logins} sign-ins</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${(a.logins / totalLogins) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}

      <Panel
        title="Live activity"
        description={updatedAt ? `Updates every minute · last checked ${format(updatedAt, 'HH:mm')}` : 'Everything happening on TaalimX'}
        actions={
          <Button variant="outline" size="sm" onClick={() => { loadStats(); setRefreshKey(x => x + 1) }}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-3 border-b px-5 py-3.5 sm:px-6">
          <FilterSelect label="Show" value={group} onChange={setGroup} options={GROUP_OPTIONS} />
          <div className="relative min-w-[14rem] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={e => onSearch(e.target.value)} placeholder="Search name, email, child…" className="h-9 rounded-full pl-9 text-sm" aria-label="Search activity" />
          </div>
          {person && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 py-1 pl-3 pr-1.5 text-sm text-primary">
              {person.name}
              <button onClick={() => setPerson(null)} aria-label="Show everyone" className="rounded-full p-0.5 hover:bg-primary/15">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          )}
        </div>
        <ActivityFeed
          group={group}
          q={q}
          userId={person?.id}
          refreshKey={refreshKey}
          onSelectPerson={item => item.user_id && setPerson({ id: item.user_id, name: item.name || item.email || 'This person' })}
        />
      </Panel>
    </div>
  )
}


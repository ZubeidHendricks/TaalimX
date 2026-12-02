'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/components/ui/use-toast'
import { Calendar, Clock, Users, AlertCircle, Wallet } from 'lucide-react'
import axios from 'axios'
import { format } from 'date-fns'
import JoinClassButton from '@/components/JoinClassButton'
import { SetupProgress, SetupItem } from '@/components/motion/SetupProgress'
import { SkeletonRows } from '@/components/motion/Skeleton'
import { api } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import { earningsByMonth, WalletSummary } from '@/lib/earnings'
import { formatTime, ymdLocal } from '@/lib/time'
import { cn } from '@/lib/utils'

interface TeacherProfile {
  id: number
  first_name: string
  last_name: string
  status: 'pending' | 'interviewed' | 'approved' | 'rejected'
  email: string
  lesson_price?: string | number | null
  currency?: string
  stripe_payouts_enabled?: boolean
}

interface Class {
  id: number
  student_first_name: string
  student_last_name: string
  subject: string
  start_time: string
  end_time: string
  status: 'scheduled' | 'confirmed' | 'completed' | 'cancelled'
  price_per_lesson: number
  currency: string
  delivery_mode?: 'online' | 'in_person'
}

export default function TeacherDashboard() {
  const router = useRouter()
  const { toast } = useToast()
  const [profile, setProfile] = useState<TeacherProfile | null>(null)
  const [upcomingClasses, setUpcomingClasses] = useState<Class[]>([])
  const [wallet, setWallet] = useState<WalletSummary | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [setup, setSetup] = useState<SetupItem[] | null>(null)

  useEffect(() => {
    fetchDashboardData()
  }, [])

  const fetchDashboardData = async () => {
    try {
      const token = localStorage.getItem('token')
      if (!token) {
        router.push('/sign-in')
        return
      }

      const config = {
        headers: { Authorization: `Bearer ${token}` }
      }

      // Fetch profile
      const profileResponse = await axios.get(
        `${process.env.NEXT_PUBLIC_API_URL}/api/teachers/profile`,
        config
      )
      setProfile(profileResponse.data)

      // Fetch upcoming classes
      const classesResponse = await axios.get(
        `${process.env.NEXT_PUBLIC_API_URL}/api/teachers/classes?status=confirmed`,
        config
      )
      // The API lists newest first: show the next 5 lessons, soonest first
      const now = Date.now()
      setUpcomingClasses(
        (classesResponse.data as Class[])
          .filter(c => new Date(c.end_time).getTime() > now)
          .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
          .slice(0, 5)
      )

      // Earnings, per currency (the wallet never mixes currencies)
      const wallet = await api.get<WalletSummary>('/api/teachers/wallet').catch(() => null)
      setWallet(wallet)

      // Setup checklist for approved teachers: price, hours, payout details
      if (profileResponse.data.status === 'approved') {
        const hours = await api.get<{ usingDefault: boolean }>('/api/teachers/availability').catch(() => null)
        setSetup([
          { label: 'Set your price and class length', description: 'What parents pay, and how long each class is (30 to 90 minutes)', href: '/teacher/payouts?tab=teaching',
            done: Boolean(Number(profileResponse.data.lesson_price)) },
          { label: 'Set your hours', description: 'When parents can book you, in your time zone', href: '/teacher/availability',
            done: hours ? !hours.usingDefault : false },
          { label: 'Add payout details', description: 'Where we send your earnings', href: '/teacher/payouts',
            done: Boolean(wallet?.hasBankDetails || profileResponse.data.stripe_payouts_enabled) }
        ])
      }

      setIsLoading(false)
    } catch (error: any) {
      console.error('Dashboard error:', error)
      if (error.response?.status === 401) {
        router.push('/sign-in')
      } else {
        toast({
          title: 'Error',
          description: 'Failed to load dashboard data',
          variant: 'destructive'
        })
      }
      setIsLoading(false)
    }
  }

  const getStatusBadge = (status: TeacherProfile['status']) => {
    switch (status) {
      case 'approved':
        return <Badge variant="success">Approved · taking bookings</Badge>
      case 'pending':
        return <Badge variant="warning">Under review</Badge>
      case 'interviewed':
        return <Badge variant="info">Interview done</Badge>
      case 'rejected':
        return <Badge variant="destructive">Not approved</Badge>
      default:
        return <Badge>{status}</Badge>
    }
  }

  if (isLoading) {
    return (
      <div className="page">
        <div className="skeleton mb-3 h-10 w-72 rounded-lg" />
        <div className="skeleton mb-10 h-5 w-96 max-w-full rounded-md" />
        <div className="skeleton mb-10 h-32 rounded-2xl" />
        <SkeletonRows rows={4} />
      </div>
    )
  }

  const currency = wallet?.currency || profile?.currency || 'USD'
  const months = earningsByMonth(wallet?.earnings || [], currency)
  const recentEarnings = months.slice(0, 3) // last 3 months
  const thisMonth = months.find(([ym]) => ym === ymdLocal().slice(0, 7))?.[1]
  const t = wallet?.totals
  const stats = [
    { label: 'Lessons this month', value: String(thisMonth?.lessons || 0) },
    { label: 'Earned this month', value: formatMoney(thisMonth ? thisMonth.paid + thisMonth.pending : 0, currency) },
    { label: 'Waiting to be paid out', value: formatMoney(t ? Number(t.held) + Number(t.available) + Number(t.in_payout) : 0, currency) },
  ]

  return (
    <div className="page">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="eyebrow">Teacher</p>
          <h1 className="page-title mt-2">
            {profile?.first_name ? `Assalamu alaikum, ${profile.first_name}` : 'Your teaching'}
          </h1>
          <p className="page-subtitle">Your next lessons, this month&rsquo;s earnings and anything that needs you.</p>
        </div>
        <div className="flex items-center gap-3">
          {profile && getStatusBadge(profile.status)}
        </div>
      </div>

      {profile?.status === 'pending' && (
        <div className="mt-8 flex gap-4 rounded-2xl border border-warning/20 bg-warning-soft p-5">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          <div>
            <h2 className="font-sans text-base font-semibold tracking-normal">We&rsquo;re reviewing your application</h2>
            <p className="mt-1 text-[15px] text-foreground/75">
              Our team checks your documents and will invite you to a short interview. We&rsquo;ll email you as soon as
              you&rsquo;re approved to take bookings.
            </p>
          </div>
        </div>
      )}

      {setup && setup.some(item => !item.done) && (
        <div className="mt-8 animate-rise-in">
          <SetupProgress title="Get ready for your first booking" items={setup} />
        </div>
      )}

      {/* Balance strip */}
      <dl className="mt-8 grid overflow-hidden rounded-2xl border bg-card shadow-card sm:grid-cols-3 sm:divide-x">
        {stats.map((stat, i) => (
          <div key={stat.label} className={i > 0 ? 'border-t p-6 sm:border-t-0' : 'p-6'}>
            <dt className="text-sm text-muted-foreground">{stat.label}</dt>
            <dd className="num mt-2 font-display text-3xl font-medium tracking-display">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1.5fr_1fr]">
        {/* Upcoming lessons */}
        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="text-2xl font-medium">Upcoming lessons</h2>
            <Link href="/teacher/classes" className="text-sm font-medium text-primary hover:underline">
              All lessons
            </Link>
          </div>
          {upcomingClasses.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed bg-card/50 px-6 py-12 text-center">
              <Calendar className="mx-auto h-6 w-6 text-muted-foreground" />
              <p className="mt-3 font-medium">No lessons booked yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Parents book into your open hours. Make sure they&rsquo;re up to date.
              </p>
              <Button asChild variant="outline" size="sm" className="mt-5">
                <Link href="/teacher/availability">Check my hours</Link>
              </Button>
            </div>
          ) : (
            <ul className="mt-4 divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
              {upcomingClasses.map((classItem) => (
                <li key={classItem.id} className="flex items-center gap-4 p-4 sm:p-5">
                  <DateBlock iso={classItem.start_time} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {classItem.student_first_name} {classItem.student_last_name}
                    </p>
                    <p className="num mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
                      <span>{classItem.subject}</span>
                      <span aria-hidden>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        {formatTime(classItem.start_time)}
                      </span>
                    </p>
                    <div className="mt-2 sm:hidden">
                      <JoinClassButton classItem={classItem} />
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 self-start text-right sm:self-center">
                    <p className="num text-sm font-medium">{formatMoney(classItem.price_per_lesson, classItem.currency)}</p>
                    <div className="hidden sm:block">
                      <JoinClassButton classItem={classItem} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent months */}
        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="text-2xl font-medium">Recent months</h2>
            <Link href="/teacher/earnings" className="text-sm font-medium text-primary hover:underline">
              Earnings
            </Link>
          </div>
          {recentEarnings.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed bg-card/50 px-6 py-10 text-center text-sm text-muted-foreground">
              Your earnings show here after your first completed lesson.
            </p>
          ) : (
            <ul className="mt-4 divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
              {recentEarnings.map(([ym, earning]) => (
                <li key={ym} className="p-5">
                  <div className="flex items-baseline justify-between">
                    <p className="font-medium">{format(new Date(`${ym}-01T12:00:00`), 'MMMM yyyy')}</p>
                    <p className="num text-sm text-muted-foreground">{earning.lessons} lessons</p>
                  </div>
                  <div className="num mt-3 grid grid-cols-3 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Earned</p>
                      <p className="mt-0.5 font-medium">{formatMoney(earning.paid + earning.pending, currency)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Paid out</p>
                      <p className={cn('mt-0.5 font-medium', earning.paid > 0 && 'text-success')}>{formatMoney(earning.paid, currency)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Pending</p>
                      <p className="mt-0.5 font-medium">{formatMoney(earning.pending, currency)}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Shortcuts */}
      <nav className="mt-10 flex flex-wrap gap-2" aria-label="Shortcuts">
        <Button variant="outline" size="sm" onClick={() => router.push('/teacher/payouts?tab=teaching')}>
          <Users /> Profile, price &amp; class length
        </Button>
        <Button variant="outline" size="sm" onClick={() => router.push('/teacher/availability')}>
          <Clock /> Teaching hours
        </Button>
        <Button variant="outline" size="sm" onClick={() => router.push('/teacher/payouts')}>
          <Wallet /> Payouts
        </Button>
      </nav>
    </div>
  )
}

const dateBlockFmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, options)
const weekdayFmt = dateBlockFmt({ weekday: 'short' })
const dayNumFmt = dateBlockFmt({ day: 'numeric' })
const monthFmt = dateBlockFmt({ month: 'short' })

// Calendar-style date chip in the teacher's own timezone
function DateBlock({ iso }: { iso: string }) {
  const d = new Date(iso)
  return (
    <div className="flex w-12 shrink-0 flex-col items-center rounded-xl border bg-background py-1.5 text-center">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{weekdayFmt.format(d)}</span>
      <span className="num font-display text-xl font-medium leading-none">{dayNumFmt.format(d)}</span>
      <span className="text-[10px] text-muted-foreground">{monthFmt.format(d)}</span>
    </div>
  )
}

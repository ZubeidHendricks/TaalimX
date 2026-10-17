'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import { Calendar, Clock, User, BookOpen, CheckCircle, Search } from 'lucide-react'
import axios from 'axios'
import { apiError, apiErrorCode } from '@/lib/api'
import { formatMoney, formatTotals, sumByCurrency } from '@/lib/money'
import JoinClassButton from '@/components/JoinClassButton'
import { format } from 'date-fns'
import WeeklyLessonsCard from '@/components/WeeklyLessonsCard'
import { SkeletonRows } from '@/components/motion/Skeleton'

interface Class {
  id: number
  student_first_name: string
  student_last_name: string
  parent_first_name: string
  parent_last_name: string
  parent_phone: string
  subject: string
  start_time: string
  end_time: string
  status: 'scheduled' | 'confirmed' | 'completed' | 'cancelled'
  price_per_lesson: number | string
  currency: string
  billing_mode?: 'prepaid' | 'pay_after'
  delivery_mode?: 'online' | 'in_person'
}

export default function TeacherClasses() {
  const router = useRouter()
  const { toast } = useToast()
  const [classes, setClasses] = useState<Class[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [filters, setFilters] = useState({
    status: '',
    startDate: '',
    endDate: '',
    search: ''
  })

  useEffect(() => {
    fetchClasses()
  }, [])

  const fetchClasses = async () => {
    try {
      setIsLoading(true)
      const token = localStorage.getItem('token')
      
      if (!token) {
        router.push('/sign-in')
        return
      }

      const params = new URLSearchParams()
      Object.entries(filters).forEach(([key, value]) => {
        if (value && value !== 'all') params.append(key, value)
      })

      const response = await axios.get(
        `${process.env.NEXT_PUBLIC_API_URL}/api/teachers/classes?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )

      setClasses(response.data)
    } catch (error) {
      toast({
        title: 'Couldn’t load lessons',
        description: 'Check your connection and try again.',
        variant: 'destructive'
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }))
  }

  const handleSearch = () => {
    fetchClasses()
  }

  const handleCompleteClass = async (classId: number) => {
    try {
      const token = localStorage.getItem('token')
      
      const response = await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/api/classes/${classId}/complete`,
        {},
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )

      const released = response.data?.earning?.net_amount
      const currency = response.data?.earning?.currency || response.data?.currency
      const paidOut = response.data?.payout?.status === 'paid'
      const charge = response.data?.charge
      if (charge?.status === 'failed') {
        toast({
          title: 'Class completed',
          description: "The parent's card was declined — you'll be paid once they settle it.",
        })
      } else {
        const where = paidOut ? 'sent to your Stripe account' : 'released to your balance'
        toast({
          title: 'Class completed',
          description: released
            ? charge?.status === 'completed'
              ? `Parent charged; ${formatMoney(released, currency)} ${where}.`
              : `${formatMoney(released, currency)} ${where}.`
            : 'Class marked as completed.',
        })
      }

      fetchClasses()
    } catch (error: any) {
      const attendance = error?.response?.data?.attendance
      toast({
        title: apiErrorCode(error) === 'ATTENDANCE_REQUIRED' ? 'Classroom attendance needed' : 'Could not complete class',
        description: attendance
          ? `${apiError(error)} Minimum: ${attendance.minimumMinutes} min each.`
          : apiError(error, 'Failed to complete class'),
        variant: 'destructive'
      })
    }
  }

  const handleCancelClass = async (classId: number) => {
    if (!window.confirm('Cancel this class? If it was paid, the parent will be refunded and you will not be paid for it.')) return
    try {
      const token = localStorage.getItem('token')
      
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/api/classes/${classId}/cancel`,
        {},
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )

      toast({
        title: 'Class cancelled',
        description: 'The parent has been notified and any payment will be refunded.',
      })

      fetchClasses()
    } catch (error) {
      toast({
        title: 'Couldn’t cancel the lesson',
        description: apiError(error, 'Please try again.'),
        variant: 'destructive'
      })
    }
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'scheduled':
        return <Badge variant="warning">Awaiting payment</Badge>
      case 'confirmed':
        return <Badge>Confirmed</Badge>
      case 'completed':
        return <Badge variant="success">Completed</Badge>
      case 'cancelled':
        return <Badge variant="secondary">Cancelled</Badge>
      default:
        return <Badge>{status}</Badge>
    }
  }

  const now = new Date()
  const stats = [
    { label: 'Upcoming, paid', value: String(classes.filter(c => c.status === 'confirmed').length) },
    {
      label: 'Completed this month',
      value: String(classes.filter(c => {
        const classDate = new Date(c.start_time)
        return c.status === 'completed' &&
               classDate.getMonth() === now.getMonth() &&
               classDate.getFullYear() === now.getFullYear()
      }).length)
    },
    {
      label: 'Completed lesson value',
      value: formatTotals(sumByCurrency(classes.filter(c => c.status === 'completed'), c => c.price_per_lesson, c => c.currency)),
      note: true
    },
  ]

  return (
    <div className="page">
      <div>
        <h1 className="page-title">Lessons</h1>
        <p className="page-subtitle">Everything booked with you. Mark lessons complete to get paid.</p>
      </div>

      <div className="mt-8">
        <WeeklyLessonsCard role="teacher" />
      </div>

      <dl className="mt-8 grid overflow-hidden rounded-2xl border bg-card shadow-card sm:grid-cols-3 sm:divide-x">
        {stats.map((stat, i) => (
          <div key={stat.label} className={i > 0 ? 'border-t p-5 sm:border-t-0' : 'p-5'}>
            <dt className="text-sm text-muted-foreground">{stat.label}</dt>
            <dd className="num mt-1.5 font-display text-2xl font-medium tracking-display">{stat.value}</dd>
            {stat.note && (
              <p className="mt-1 text-xs text-muted-foreground">
                Before platform fee · <a href="/teacher/payouts" className="underline underline-offset-2 hover:text-foreground">Payouts</a>
              </p>
            )}
          </div>
        ))}
      </dl>

      {/* Filters */}
      <div className="mt-10 flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card lg:flex-row lg:items-end">
        <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="space-y-1.5">
            <Label htmlFor="search" className="text-xs text-muted-foreground">Search</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="search"
                className="pl-10"
                placeholder="Student or subject"
                value={filters.search}
                onChange={(e) => handleFilterChange('search', e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleSearch() }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="status" className="text-xs text-muted-foreground">Status</Label>
            <Select
              value={filters.status}
              onValueChange={(value) => handleFilterChange('status', value)}
            >
              <SelectTrigger id="status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="scheduled">Awaiting payment</SelectItem>
                <SelectItem value="confirmed">Paid / upcoming</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="startDate" className="text-xs text-muted-foreground">From</Label>
            <Input
              id="startDate"
              type="date"
              value={filters.startDate}
              onChange={(e) => handleFilterChange('startDate', e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="endDate" className="text-xs text-muted-foreground">To</Label>
            <Input
              id="endDate"
              type="date"
              value={filters.endDate}
              onChange={(e) => handleFilterChange('endDate', e.target.value)}
            />
          </div>
        </div>

        <Button variant="outline" className="h-11 lg:w-auto" onClick={handleSearch}>
          Apply filters
        </Button>
      </div>

      {/* Lessons list */}
      <div className="mt-6">
        {isLoading ? (
          <SkeletonRows rows={5} />
        ) : classes.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-card/50 px-6 py-14 text-center">
            <Calendar className="mx-auto h-6 w-6 text-muted-foreground" />
            <p className="mt-3 font-medium">No lessons match these filters</p>
            <p className="mt-1 text-sm text-muted-foreground">Try clearing the dates or choosing a different status.</p>
          </div>
        ) : (
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
            {classes.map((classItem) => (
              <li key={classItem.id} className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-sans text-base font-semibold tracking-normal">
                      {classItem.student_first_name} {classItem.student_last_name}
                    </h3>
                    {getStatusBadge(classItem.status)}
                    {classItem.status !== 'cancelled' && (
                      <Badge variant="outline">
                        {classItem.billing_mode === 'pay_after' ? 'Card after class' : 'Prepaid'}
                      </Badge>
                    )}
                    {classItem.delivery_mode === 'in_person' && <Badge variant="outline">In person</Badge>}
                  </div>

                  <div className="num flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <BookOpen className="h-3.5 w-3.5" />
                      {classItem.subject}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5" />
                      {format(new Date(classItem.start_time), 'EEE d MMM yyyy')}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" />
                      {format(new Date(classItem.start_time), 'HH:mm')}–{format(new Date(classItem.end_time), 'HH:mm')}
                    </span>
                  </div>

                  <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
                    <User className="h-3.5 w-3.5" />
                    {classItem.parent_first_name} {classItem.parent_last_name}
                    {classItem.parent_phone && (
                      <>
                        <span aria-hidden>·</span>
                        <a href={`tel:${classItem.parent_phone}`} className="num hover:text-foreground">{classItem.parent_phone}</a>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-4 md:justify-end">
                  <p className="num font-display text-xl font-medium">{formatMoney(classItem.price_per_lesson, classItem.currency)}</p>

                  {(classItem.status === 'scheduled' || classItem.status === 'confirmed') && (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <JoinClassButton classItem={classItem} />
                      {classItem.status === 'confirmed' && new Date(classItem.start_time) <= new Date() && (
                        <Button size="sm" onClick={() => handleCompleteClass(classItem.id)}>
                          <CheckCircle /> Mark complete
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                        onClick={() => handleCancelClass(classItem.id)}
                      >
                        Cancel
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

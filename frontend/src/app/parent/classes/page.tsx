'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/use-toast'
import { SkeletonRows } from '@/components/motion/Skeleton'
import { CreditCard, MapPin, SlidersHorizontal, Video } from 'lucide-react'
import Link from 'next/link'
import axios from 'axios'
import PaymentPicker from '@/components/PaymentPicker'
import JoinClassButton from '@/components/JoinClassButton'
import OutstandingBanner from '@/components/OutstandingBanner'
import WeeklyLessonsCard from '@/components/WeeklyLessonsCard'
import { formatDay, formatDateTime, formatTime } from '@/lib/time'
import { apiError } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import { isPast } from 'date-fns'
import { DateBlock, EmptyState, PageHeader } from '../_ui'

interface Class {
  id: number
  teacher_first_name: string
  teacher_last_name: string
  student_first_name: string
  student_last_name: string
  subject: string
  start_time: string
  end_time: string
  status: 'scheduled' | 'confirmed' | 'completed' | 'cancelled'
  price_per_lesson: number
  currency: string
  billing_mode?: 'prepaid' | 'pay_after'
  delivery_mode?: 'online' | 'in_person'
}

export default function ParentClasses() {
  const router = useRouter()
  const { toast } = useToast()
  const [classes, setClasses] = useState<Class[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [filters, setFilters] = useState({
    status: '',
    startDate: '',
    endDate: '',
    studentId: ''
  })
  const [students, setStudents] = useState<{id: number, name: string}[]>([])
  const [payingClass, setPayingClass] = useState<Class | null>(null)

  useEffect(() => {
    fetchClassesAndStudents()
  }, [])

  const fetchClassesAndStudents = async () => {
    try {
      setIsLoading(true)
      const token = localStorage.getItem('token')
      
      if (!token) {
        router.push('/sign-in')
        return
      }

      const config = {
        headers: { Authorization: `Bearer ${token}` }
      }

      // Fetch students
      const studentsResponse = await axios.get(
        `${process.env.NEXT_PUBLIC_API_URL}/api/students`,
        config
      )
      
      setStudents(studentsResponse.data.map((student: any) => ({
        id: student.id,
        name: `${student.first_name} ${student.last_name}`
      })))

      // Fetch classes
      const params = new URLSearchParams()
      Object.entries(filters).forEach(([key, value]) => {
        if (value && value !== 'all') params.append(key, value)
      })

      const classesResponse = await axios.get(
        `${process.env.NEXT_PUBLIC_API_URL}/api/classes?${params.toString()}`,
        config
      )
      
      setClasses(classesResponse.data)
      setIsLoading(false)
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to load classes',
        variant: 'destructive'
      })
      setIsLoading(false)
    }
  }

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }))
  }

  const handleApplyFilters = () => {
    fetchClassesAndStudents()
  }

  const handleCancelClass = async (classItem: Class) => {
    const classId = classItem.id
    const paidUpfront = classItem.status === 'confirmed' && classItem.billing_mode !== 'pay_after'
    const message = paidUpfront
      ? 'Cancel this paid class? Your payment will be refunded by TaalimX.'
      : classItem.billing_mode === 'pay_after'
        ? 'Cancel this class? Your card will not be charged.'
        : 'Cancel this booking?'
    if (!window.confirm(message)) return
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
        description: paidUpfront
          ? 'We will process your refund shortly.'
          : 'Your booking has been cancelled.',
      })

      fetchClassesAndStudents()
    } catch (error) {
      toast({
        title: 'Error',
        description: apiError(error, 'Failed to cancel class'),
        variant: 'destructive'
      })
    }
  }

  const getStatusBadge = (status: string, billingMode?: string) => {
    switch (status) {
      case 'scheduled':
        return <Badge variant="warning">Awaiting payment</Badge>
      case 'confirmed':
        return billingMode === 'pay_after'
          ? <Badge>Confirmed</Badge>
          : <Badge variant="success">Paid</Badge>
      case 'completed':
        return <Badge variant="secondary">Completed</Badge>
      case 'cancelled':
        return <Badge variant="destructive">Cancelled</Badge>
      default:
        return <Badge variant="outline">{status}</Badge>
    }
  }

  // Group classes by status
  const isOpen = (c: Class) => c.status === 'scheduled' || c.status === 'confirmed'
  const upcomingClasses = classes.filter(c => isOpen(c) && !isPast(new Date(c.end_time)))
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
  const pastClasses = classes.filter(c => c.status === 'completed' || (isOpen(c) && isPast(new Date(c.end_time))))
    .sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime())
  const cancelledClasses = classes.filter(c => c.status === 'cancelled')

  const [showFilters, setShowFilters] = useState(false)

  const lessonRow = (classItem: Class, actions: boolean) => (
    <li key={classItem.id} className={`flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-6 ${classItem.status === 'cancelled' ? 'opacity-70' : ''}`}>
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <DateBlock date={classItem.start_time} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-sans text-base font-semibold tracking-normal">{classItem.subject}</h3>
            {getStatusBadge(classItem.status, classItem.billing_mode)}
          </div>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">
            {classItem.student_first_name} with {classItem.teacher_first_name} {classItem.teacher_last_name}
          </p>
          <p className="num mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span>{formatDay(classItem.start_time)} · {formatTime(classItem.start_time)}–{formatTime(classItem.end_time)}</span>
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              {classItem.delivery_mode === 'in_person' ? <MapPin className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
              {classItem.delivery_mode === 'in_person' ? 'In person' : 'Online'}
            </span>
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t pt-3 sm:justify-end sm:border-0 sm:pt-0">
        <p className="num font-medium sm:order-first sm:mr-2">{formatMoney(classItem.price_per_lesson, classItem.currency)}</p>
        {actions && (
          <div className="flex items-center gap-2">
            <JoinClassButton classItem={classItem} />
            {classItem.status === 'scheduled' && (
              <Button size="sm" onClick={() => setPayingClass(classItem)}>
                <CreditCard /> Pay now
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
              onClick={() => handleCancelClass(classItem)}
            >
              Cancel
            </Button>
          </div>
        )}
      </div>
    </li>
  )

  const lessonList = (items: Class[], actions: boolean, empty: React.ReactNode) =>
    items.length === 0 ? empty : (
      <ul className="divide-y rounded-2xl border bg-card shadow-card">
        {items.map(c => lessonRow(c, actions))}
      </ul>
    )

  return (
    <div className="page">
      <PageHeader
        title="Lessons"
        subtitle="Everything booked for your children, past and upcoming."
        actions={
          <Button asChild>
            <Link href="/parent/teachers">Book a lesson</Link>
          </Button>
        }
      />

      <div className="mb-8 empty:hidden">
        <OutstandingBanner />
      </div>

      <WeeklyLessonsCard role="parent" onChanged={fetchClassesAndStudents} />

      <Tabs defaultValue="upcoming">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="upcoming">
              Upcoming <span className="num ml-1.5 text-muted-foreground">{upcomingClasses.length}</span>
            </TabsTrigger>
            <TabsTrigger value="past">
              Past <span className="num ml-1.5 text-muted-foreground">{pastClasses.length}</span>
            </TabsTrigger>
            <TabsTrigger value="cancelled">
              Cancelled <span className="num ml-1.5 text-muted-foreground">{cancelledClasses.length}</span>
            </TabsTrigger>
          </TabsList>
          <Button variant="outline" size="sm" onClick={() => setShowFilters(v => !v)} aria-expanded={showFilters}>
            <SlidersHorizontal /> Filters
          </Button>
        </div>

        {showFilters && (
          <div className="mb-6 grid gap-4 rounded-2xl border bg-card p-4 shadow-card sm:grid-cols-2 sm:p-5 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] lg:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="status" className="text-xs text-muted-foreground">Status</Label>
              <Select value={filters.status} onValueChange={(value) => handleFilterChange('status', value)}>
                <SelectTrigger id="status">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="scheduled">Awaiting payment</SelectItem>
                  <SelectItem value="confirmed">Confirmed</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="studentId" className="text-xs text-muted-foreground">Child</Label>
              <Select value={filters.studentId} onValueChange={(value) => handleFilterChange('studentId', value)}>
                <SelectTrigger id="studentId">
                  <SelectValue placeholder="All children" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All children</SelectItem>
                  {students.map((student) => (
                    <SelectItem key={student.id} value={student.id.toString()}>
                      {student.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="startDate" className="text-xs text-muted-foreground">From</Label>
              <Input id="startDate" type="date" value={filters.startDate} onChange={(e) => handleFilterChange('startDate', e.target.value)} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="endDate" className="text-xs text-muted-foreground">To</Label>
              <Input id="endDate" type="date" value={filters.endDate} onChange={(e) => handleFilterChange('endDate', e.target.value)} />
            </div>

            <Button className="h-11" onClick={handleApplyFilters}>Apply</Button>
          </div>
        )}

        {isLoading ? (
          <SkeletonRows rows={4} className="[&>*]:h-24 [&>*]:rounded-2xl" />
        ) : (
          <>
            <TabsContent value="upcoming" className="mt-0">
              {lessonList(upcomingClasses, true, (
                <EmptyState
                  title="No upcoming lessons"
                  body="Book a lesson and it will show up here."
                  action={<Button onClick={() => router.push('/parent/teachers')}>Find a teacher</Button>}
                />
              ))}
            </TabsContent>

            <TabsContent value="past" className="mt-0">
              {lessonList(pastClasses, false, <EmptyState title="No past lessons yet" />)}
            </TabsContent>

            <TabsContent value="cancelled" className="mt-0">
              {lessonList(cancelledClasses, false, <EmptyState title="No cancelled lessons" />)}
            </TabsContent>
          </>
        )}
      </Tabs>

      <PaymentPicker
        open={!!payingClass}
        onOpenChange={(open) => !open && setPayingClass(null)}
        classId={payingClass?.id ?? null}
        amount={payingClass?.price_per_lesson}
        currency={payingClass?.currency}
        description={payingClass ? `${payingClass.subject} with ${payingClass.teacher_first_name} ${payingClass.teacher_last_name} on ${formatDateTime(payingClass.start_time)}` : undefined}
      />
    </div>
  )
}

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import {
  Calendar,
  GraduationCap,
  Star,
  ArrowLeft,
  Check,
  CreditCard,
  ShieldCheck,
  Video,
  Users,
  Repeat,
  Globe2,
  Sunrise,
  Sun,
  Moon
} from 'lucide-react'
import Link from 'next/link'
import axios from 'axios'
import PaymentPicker from '@/components/PaymentPicker'
import OutstandingBanner from '@/components/OutstandingBanner'
import { api, apiError, apiErrorCode, cardLabel, SavedCard } from '@/lib/api'
import { formatMoney, canCardPay, payNowMethods } from '@/lib/money'
import { SuccessCelebration } from '@/components/motion/SuccessCelebration'
import { StagedProgress } from '@/components/motion/StagedProgress'
import { Skeleton } from '@/components/motion/Skeleton'
import { AnimatePresence, motion } from 'framer-motion'
import { easeOut, spring } from '@/lib/motion'
import { addDaysYmd, deviceTimezone, formatDay, formatTime, formatWeekday, formatYmd, partOfDay, timezoneAbbr, timezoneCity, ymdLocal } from '@/lib/time'
import { Avatar, priceShort } from '../_ui'

interface Teacher {
  id: number
  first_name: string
  last_name: string
  email: string
  subjects: string[]
  average_rating: number
  total_classes: number
  hourly_rate: number
  lesson_price?: number | string | null
  lesson_duration_minutes?: number
  currency: string
  timezone?: string | null
  qualifications: Array<{
    institution: string
    qualification: string
    year_completed: number
  }>
}

interface Student {
  id: number
  first_name: string
  last_name: string
  arabic_recitation_level: string
}

interface TimeSlot {
  start: string
  end: string
  // HH:MM in the viewer's timezone, and in the teacher's
  label: string
  teacherLabel?: string
}

type SeriesBooked = {
  series: { id: number; weekday: number; subject: string }
  created: number
  skipped: { date: string; reason: string }[]
}

const PARTS = [
  { key: 'Morning', icon: Sunrise },
  { key: 'Afternoon', icon: Sun },
  { key: 'Evening', icon: Moon }
] as const

const BOOKING_STEPS = ["Checking the teacher's calendar…", 'Reserving your slot…', 'Confirming your booking…']
const SERIES_STEPS = ["Checking the teacher's calendar…", 'Booking the next few weeks…', 'Setting up weekly lessons…']

export default function BookClass() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { toast } = useToast()
  
  const [teacher, setTeacher] = useState<Teacher | null>(null)
  const [students, setStudents] = useState<Student[]>([])
  const [availableSlots, setAvailableSlots] = useState<TimeSlot[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [bookingInProgress, setBookingInProgress] = useState(false)
  const [bookedClassId, setBookedClassId] = useState<number | null>(null)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [cards, setCards] = useState<SavedCard[]>([])
  // 'card' = charge the saved card after the class; 'prepay' = pay now
  const [payWith, setPayWith] = useState<'card' | 'prepay'>('prepay')
  const [deliveryMode, setDeliveryMode] = useState<'online' | 'in_person'>('online')
  const [hasOutstanding, setHasOutstanding] = useState(false)
  const [outstandingRefresh, setOutstandingRefresh] = useState(0)
  const [confirmedOnCard, setConfirmedOnCard] = useState<{ startTime: string; card: string } | null>(null)
  // Weekly lessons (saved card only): null = one-off, 0 = until stopped, n = n weeks
  const [repeatWeeks, setRepeatWeeks] = useState<number | null>(null)
  const [seriesBooked, setSeriesBooked] = useState<SeriesBooked | null>(null)
  const [slotNotice, setSlotNotice] = useState<string | null>(null)
  
  const [bookingDetails, setBookingDetails] = useState({
    teacherId: parseInt(searchParams.get('teacher') || '0'),
    studentId: parseInt(searchParams.get('student') || '0'),
    subject: '',
    date: ymdLocal(),
    timeSlot: '',
    price: 0
  })

  const subjects = [
    'Quran Recitation',
    'Tajweed',
    'Islamic Studies',
    'Arabic Language',
    'Hadith Studies',
    'Fiqh',
    'Seerah'
  ]

  useEffect(() => {
    fetchInitialData()
  }, [searchParams])

  const fetchInitialData = async () => {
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
      setStudents(studentsResponse.data)

      // A default saved card means the class can be charged after it happens
      const savedCards = await api.get<SavedCard[]>('/api/payment-methods').catch(() => [] as SavedCard[])
      setCards(savedCards)

      // Fetch teacher details if teacher ID is provided
      const teacherId = searchParams.get('teacher')
      if (teacherId) {
        const teacherResponse = await axios.get(
          `${process.env.NEXT_PUBLIC_API_URL}/api/search/teachers/${teacherId}`,
          config
        )
        
        setTeacher(teacherResponse.data)
        // The card that will be charged: the default one if it can pay in the teacher's currency
        const currency = teacherResponse.data.currency
        const usable = savedCards.filter(c => canCardPay(c, currency))
        setPayWith((usable.find(c => c.isDefault) || usable[0]) ? 'card' : 'prepay')
        
        // Price is set by the teacher; shown here, enforced by the server
        setBookingDetails(prev => ({
          ...prev,
          price: Number(teacherResponse.data.lesson_price || teacherResponse.data.hourly_rate || 0)
        }))

        // Fetch availability for today
        fetchAvailability(teacherId, bookingDetails.date)
      }

      setIsLoading(false)
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to load initial data',
        variant: 'destructive'
      })
      setIsLoading(false)
    }
  }

  const fetchAvailability = async (teacherId: string, date: string) => {
    try {
      setLoadingSlots(true)
      const token = localStorage.getItem('token')
      
      const response = await axios.get(
        // `date` is the parent's own day; labels come back in their timezone
        `${process.env.NEXT_PUBLIC_API_URL}/api/search/teachers/${teacherId}/availability?date=${date}&tz=${encodeURIComponent(deviceTimezone())}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )
      
      // Fall back for an older API without labels
      setAvailableSlots(response.data.slots || (response.data.availableSlots || []).map((s: { start: string; end: string }) => ({ ...s, label: formatTime(s.start) })))
      setLoadingSlots(false)
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to fetch teacher availability',
        variant: 'destructive'
      })
      setLoadingSlots(false)
      setAvailableSlots([])
    }
  }

  const handleBookingDetailChange = (field: string, value: string | number) => {
    setBookingDetails(prev => ({
      ...prev,
      [field]: value
    }))

    // Fetch availability when date changes
    if (field === 'date' && typeof value === 'string') {
      setSlotNotice(null)
      setBookingDetails(prev => ({ ...prev, date: value, timeSlot: '' }))
      fetchAvailability(bookingDetails.teacherId.toString(), value)
    }
  }

  const currency = teacher?.currency || 'USD'
  const usableCards = cards.filter(c => canCardPay(c, currency))
  const defaultCard = usableCards.find(c => c.isDefault) || usableCards[0] || null
  const viewerTz = deviceTimezone()
  const teacherTz = teacher?.timezone || null
  const otherZone = Boolean(teacherTz && teacherTz !== viewerTz)

  // Weekly lessons need the saved card (charged after each lesson)
  const canRepeat = Boolean(defaultCard) && payWith === 'card'
  const weekly = canRepeat && repeatWeeks !== null

  const groupedSlots = useMemo(() => {
    const groups: Record<string, TimeSlot[]> = { Morning: [], Afternoon: [], Evening: [] }
    for (const slot of availableSlots) groups[partOfDay(slot.label)].push(slot)
    return groups
  }, [availableSlots])

  const selectedStart = bookingDetails.timeSlot ? bookingDetails.timeSlot.split('|')[0] : null

  const handleBookClass = async () => {
    // Validate booking details
    if (!bookingDetails.studentId) {
      toast({
        title: 'Error',
        description: 'Please select a student',
        variant: 'destructive'
      })
      return
    }

    if (!bookingDetails.subject) {
      toast({
        title: 'Error',
        description: 'Please select a subject',
        variant: 'destructive'
      })
      return
    }

    if (!bookingDetails.timeSlot) {
      toast({
        title: 'Error',
        description: 'Please select a time slot',
        variant: 'destructive'
      })
      return
    }

    // A class that was already booked in this session just needs paying
    if (bookedClassId) {
      setPaymentOpen(true)
      return
    }

    try {
      setBookingInProgress(true)
      setSlotNotice(null)
      const [startTime, endTime] = bookingDetails.timeSlot.split('|')

      if (weekly) {
        // Weekly lessons on the saved card; the first lesson is this slot
        const result = await api.post<SeriesBooked>('/api/classes/recurring', {
          teacherId: bookingDetails.teacherId,
          studentId: bookingDetails.studentId,
          subject: bookingDetails.subject,
          startTime,
          weeks: repeatWeeks || null,
          deliveryMode
        })
        setSeriesBooked(result)
        setBookingInProgress(false)
        window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }

      // Create class (status 'scheduled' = booked, awaiting payment)
      const created = await api.post('/api/classes', {
        teacherId: bookingDetails.teacherId,
        studentId: bookingDetails.studentId,
        subject: bookingDetails.subject,
        startTime,
        endTime,
        payment: defaultCard ? payWith : 'prepay',
        deliveryMode
      })

      setBookedClassId(created.id)
      setBookingDetails(prev => ({ ...prev, price: Number(created.price_per_lesson) }))
      if (created.paymentRequired === false) {
        // Confirmed now; the saved card is charged after the class (no checkout)
        const saved = created.savedCard
        setConfirmedOnCard({ startTime, card: saved ? cardLabel(saved) : 'your saved card' })
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } else {
        setPaymentOpen(true)
      }
      setBookingInProgress(false)
    } catch (error: any) {
      const code = apiErrorCode(error)
      setBookingInProgress(false)
      if (code === 'OUTSTANDING_BALANCE') {
        setHasOutstanding(true)
        setOutstandingRefresh(n => n + 1)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
      if (code === 'NO_SAVED_CARD') {
        // No saved card can pay in the teacher's currency
        setPayWith('prepay')
        setRepeatWeeks(null)
      }
      if (code === 'SLOT_TAKEN' || code === 'OUTSIDE_AVAILABILITY') {
        // Someone else got there first (or hours changed): show fresh times
        setBookingDetails(prev => ({ ...prev, timeSlot: '' }))
        setSlotNotice(
          code === 'SLOT_TAKEN'
            ? 'Sorry, that time was just taken. Here are the times that are still free.'
            : "The teacher's hours have changed. Here are the times you can book now."
        )
        fetchAvailability(bookingDetails.teacherId.toString(), bookingDetails.date)
        return
      }
      toast({
        title: code === 'OUTSTANDING_BALANCE' ? 'Unpaid lessons' : code === 'NO_SAVED_CARD' ? `Your card can't pay in ${currency}` : 'Could not book',
        description: apiError(error, 'Failed to book class'),
        variant: 'destructive'
      })
    }
  }

  const selectedStudent = students.find(s => s.id === bookingDetails.studentId)
  const teacherName = teacher ? `${teacher.first_name} ${teacher.last_name}` : ''
  const lessonCount = Number(teacher?.total_classes) || 0
  const rating = Number(teacher?.average_rating) || 0
  const today = ymdLocal()
  const days = Array.from({ length: 14 }, (_, i) => addDaysYmd(today, i))
  const dateInStrip = days.includes(bookingDetails.date)
  const done = Boolean(confirmedOnCard || seriesBooked)

  if (isLoading) {
    return (
      <div className="page" role="status" aria-label="Loading">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-6 h-24 w-full max-w-2xl rounded-2xl" />
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-4">
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-80 w-full rounded-2xl" />
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <button
        type="button"
        onClick={() => router.back()}
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <div className="mb-6 empty:hidden">
        <OutstandingBanner onChange={setHasOutstanding} refreshKey={outstandingRefresh} />
      </div>

      {done && (
        <div className="mb-10 rounded-2xl border bg-card px-6 py-12 shadow-card">
          {seriesBooked ? (
            <SuccessCelebration
              title="Weekly lessons booked"
              actions={
                <>
                  <Button asChild size="lg"><Link href="/parent/classes">See the schedule</Link></Button>
                  <Button asChild size="lg" variant="outline"><Link href="/parent/dashboard">Back to home</Link></Button>
                </>
              }
            >
              <p>
                {bookingDetails.subject} with {teacher?.first_name} every{' '}
                {selectedStart ? `${formatWeekday(selectedStart)} at ${formatTime(selectedStart)}` : ''}.
                {' '}{seriesBooked.created} lesson{seriesBooked.created === 1 ? ' is' : 's are'} in the calendar and we&apos;ll keep adding more.
                Each lesson is charged to your card after it happens.
              </p>
              {seriesBooked.skipped.length > 0 && (
                <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
                  {teacher?.first_name} isn&apos;t available on {seriesBooked.skipped.map(x => formatYmd(x.date, { day: 'numeric', month: 'short' })).join(', ')}, so
                  {seriesBooked.skipped.length === 1 ? ' that week was' : ' those weeks were'} skipped.
                </p>
              )}
            </SuccessCelebration>
          ) : confirmedOnCard && (
            <SuccessCelebration
              title="Lesson booked"
              actions={
                <>
                  <Button asChild size="lg"><Link href="/parent/classes">See my lessons</Link></Button>
                  <Button size="lg" variant="outline" onClick={() => router.push('/parent/teachers')}>Book another teacher</Button>
                </>
              }
            >
              {bookingDetails.subject} with {teacher?.first_name} on {formatDay(confirmedOnCard.startTime)} at{' '}
              {formatTime(confirmedOnCard.startTime)}. {confirmedOnCard.card} will be charged{' '}
              <span className="num">{formatMoney(bookingDetails.price, currency)}</span> after the lesson is completed.
            </SuccessCelebration>
          )}
        </div>
      )}

      {!teacher ? (
        <div className="mx-auto max-w-lg rounded-2xl border border-dashed bg-card/60 px-6 py-14 text-center">
          <h1 className="page-title">Book a lesson</h1>
          <p className="mt-3 text-muted-foreground">Choose a teacher first, then pick a time that suits you.</p>
          <Button className="mt-6" size="lg" onClick={() => router.push('/parent/teachers')}>Find a teacher</Button>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
          <div className="min-w-0">
            {/* Teacher */}
            <div className="flex items-start gap-5">
              <Avatar name={teacherName} size="lg" className="h-16 w-16 text-2xl" />
              <div className="min-w-0 flex-1">
                <p className="eyebrow">Book a lesson with</p>
                <h1 className="mt-1.5 flex items-center gap-2 font-display text-3xl font-medium leading-tight md:text-4xl">
                  {teacherName}
                  <ShieldCheck className="h-5 w-5 shrink-0 text-success" aria-label="Verified teacher" />
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  {lessonCount > 0 && rating > 0 ? (
                    <span className="inline-flex items-center gap-1 text-foreground">
                      <Star className="h-3.5 w-3.5 fill-gold text-gold" />
                      <span className="num font-medium">{rating.toFixed(1)}</span>
                      <span className="text-muted-foreground">· {lessonCount} lessons</span>
                    </span>
                  ) : (
                    <Badge variant="gold">New on TaalimX</Badge>
                  )}
                  {teacher.subjects?.length > 0 && <span>{teacher.subjects.join(' · ')}</span>}
                  {otherZone && teacherTz && (
                    <span className="inline-flex items-center gap-1">
                      <Globe2 className="h-3.5 w-3.5" /> Teaches from {timezoneCity(teacherTz)}
                    </span>
                  )}
                </div>
                {teacher.qualifications?.length > 0 && (
                  <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
                    {teacher.qualifications.slice(0, 2).map((qual, index) => (
                      <li key={index} className="flex items-center gap-1.5">
                        <GraduationCap className="h-4 w-4 shrink-0" />
                        <span>{qual.qualification}, {qual.institution} <span className="num">({qual.year_completed})</span></span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className={`mt-10 divide-y rounded-2xl border bg-card shadow-card ${done ? 'pointer-events-none opacity-60' : ''}`}>
              {/* 1. Child */}
              <Step n={1} title="Who is the lesson for?">
                {students.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Add a child on your <Link href="/parent/dashboard" className="font-medium text-primary underline-offset-4 hover:underline">home page</Link> first.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Child">
                    {students.map((student) => {
                      const selected = bookingDetails.studentId === student.id
                      return (
                        <button
                          key={student.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => handleBookingDetailChange('studentId', student.id)}
                          className={`flex items-center gap-2.5 rounded-full border py-1.5 pl-1.5 pr-4 text-sm font-medium transition-colors ${selected ? 'border-primary bg-primary-soft text-primary' : 'bg-background hover:border-foreground/30'}`}
                        >
                          <Avatar name={`${student.first_name} ${student.last_name}`} tone="green" size="sm" className="h-7 w-7 text-xs" />
                          {student.first_name}
                          {selected && <Check className="h-4 w-4" />}
                        </button>
                      )
                    })}
                  </div>
                )}
              </Step>

              {/* 2. Subject */}
              <Step n={2} title="What will they learn?">
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Subject">
                  {subjects.map((subject) => {
                    const selected = bookingDetails.subject === subject
                    const teaches = teacher.subjects?.some(s => subject.toLowerCase().startsWith(s.toLowerCase().split(' ')[0]))
                    return (
                      <button
                        key={subject}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => handleBookingDetailChange('subject', subject)}
                        className={`rounded-full border px-4 py-2 text-sm transition-colors ${selected ? 'border-primary bg-primary text-primary-foreground' : teaches ? 'border-primary/30 bg-background font-medium hover:border-primary' : 'bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground'}`}
                      >
                        {subject}
                      </button>
                    )
                  })}
                </div>
              </Step>

              {/* 3. Where */}
              <Step n={3} title="Where?">
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Where">
                  {([
                    { value: 'online', icon: Video, title: 'Online classroom', body: 'Join from a laptop or phone' },
                    { value: 'in_person', icon: Users, title: 'In person', body: 'The teacher comes to you' },
                  ] as const).map(opt => {
                    const selected = deliveryMode === opt.value
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setDeliveryMode(opt.value)}
                        className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-colors ${selected ? 'border-primary bg-primary-soft/60 ring-1 ring-primary' : 'bg-background hover:border-foreground/30'}`}
                      >
                        <opt.icon className={`mt-0.5 h-5 w-5 ${selected ? 'text-primary' : 'text-muted-foreground'}`} />
                        <span>
                          <span className="block font-medium">{opt.title}</span>
                          <span className="block text-sm text-muted-foreground">{opt.body}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </Step>

              {/* 4. Day and time */}
              <Step n={4} title="Pick a day and time">
                <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2 [scrollbar-width:none]" role="radiogroup" aria-label="Day">
                  {days.map(day => {
                    const selected = bookingDetails.date === day
                    return (
                      <button
                        key={day}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => handleBookingDetailChange('date', day)}
                        className={`flex w-14 shrink-0 snap-start flex-col items-center rounded-xl border py-2.5 transition-colors ${selected ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:border-foreground/30'}`}
                      >
                        <span className={`text-[11px] font-semibold uppercase tracking-wide ${selected ? 'text-primary-foreground/75' : 'text-muted-foreground'}`}>
                          {day === today ? 'Today' : formatYmd(day, { weekday: 'short' })}
                        </span>
                        <span className="num mt-0.5 font-display text-xl font-medium leading-none">{formatYmd(day, { day: 'numeric' })}</span>
                      </button>
                    )
                  })}
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-medium">
                    {formatYmd(bookingDetails.date, { weekday: 'long', day: 'numeric', month: 'long' })}
                  </p>
                  <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <Calendar className="h-4 w-4" />
                    <span className="sr-only">Pick another date</span>
                    <input
                      type="date"
                      value={bookingDetails.date}
                      min={ymdLocal()}
                      max={addDaysYmd(ymdLocal(), 60)}
                      onChange={(e) => e.target.value && handleBookingDetailChange('date', e.target.value)}
                      className={`rounded-lg border bg-background px-2.5 py-1.5 text-sm ${dateInStrip ? '' : 'border-primary text-foreground'}`}
                    />
                  </label>
                </div>

                <AnimatePresence>
                  {slotNotice && (
                    <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={easeOut}
                      className="mt-4 rounded-lg bg-warning-soft px-3.5 py-2.5 text-sm text-warning">
                      {slotNotice}
                    </motion.p>
                  )}
                </AnimatePresence>

                <div className="mt-5">
                  {loadingSlots ? (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                      {Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="h-11 rounded-full" />)}
                    </div>
                  ) : availableSlots.length === 0 ? (
                    <div className="rounded-xl bg-secondary/70 px-4 py-6 text-center">
                      <p className="text-sm text-muted-foreground">
                        {teacher.first_name} has no free times on {formatYmd(bookingDetails.date)}.
                      </p>
                      <Button variant="link" className="mt-1"
                        onClick={() => handleBookingDetailChange('date', addDaysYmd(bookingDetails.date, 1))}>
                        Try the next day
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {PARTS.filter(p => groupedSlots[p.key].length > 0).map(({ key, icon: Icon }) => (
                        <div key={key}>
                          <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            <Icon className="h-3.5 w-3.5" /> {key}
                          </p>
                          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                            {groupedSlots[key].map((slot) => {
                              const value = `${slot.start}|${slot.end}`
                              const selected = bookingDetails.timeSlot === value
                              return (
                                <button
                                  key={slot.start}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => { setSlotNotice(null); handleBookingDetailChange('timeSlot', value) }}
                                  title={otherZone && slot.teacherLabel && teacherTz ? `${slot.label} your time · ${slot.teacherLabel} in ${timezoneCity(teacherTz)}` : undefined}
                                  className={`num relative ${otherZone ? 'h-12 rounded-2xl' : 'h-11 rounded-full'} border text-sm font-medium transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-95 motion-reduce:active:scale-100 ${selected ? 'border-primary text-primary-foreground' : 'bg-background hover:border-primary/60'}`}
                                >
                                  {selected && (
                                    <motion.span layoutId="selected-slot" transition={spring} className={`absolute inset-0 bg-primary ${otherZone ? 'rounded-2xl' : 'rounded-full'}`} />
                                  )}
                                  <span className="relative block leading-tight">{slot.label}</span>
                                  {otherZone && slot.teacherLabel && (
                                    <span className={`relative block text-[10px] font-normal leading-tight ${selected ? 'text-primary-foreground/75' : 'text-muted-foreground'}`}>
                                      {slot.teacherLabel} {teacherTz ? timezoneCity(teacherTz) : ''}
                                    </span>
                                  )}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Globe2 className="h-3.5 w-3.5" />
                    Times in your time zone{timezoneAbbr(viewerTz) ? ` · ${timezoneAbbr(viewerTz)}` : ''}
                    {otherZone && teacherTz && <> · {teacher.first_name}&apos;s time in {timezoneCity(teacherTz)} shown underneath</>}
                  </p>
                </div>
              </Step>
            </div>
          </div>

          {/* Summary */}
          <aside className="lg:pt-2">
            <div className="sticky top-24 rounded-2xl border bg-card p-6 shadow-lift">
              <h2 className="text-xl font-medium">Your booking</h2>

              <dl className="mt-5 space-y-3 text-sm">
                <SummaryRow label="Child" value={selectedStudent ? `${selectedStudent.first_name} ${selectedStudent.last_name}` : null} placeholder="Choose a child" />
                <SummaryRow label="Subject" value={bookingDetails.subject || null} placeholder="Choose a subject" />
                <SummaryRow label="Where" value={deliveryMode === 'online' ? 'Online classroom' : 'In person'} />
                <SummaryRow label="Date" value={formatYmd(bookingDetails.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} />
                <SummaryRow
                  label="Time"
                  value={bookingDetails.timeSlot
                    ? `${formatTime(bookingDetails.timeSlot.split('|')[0])} – ${formatTime(bookingDetails.timeSlot.split('|')[1])}`
                    : null}
                  placeholder="Choose a time"
                />
              </dl>

              <div className="mt-5 flex items-baseline justify-between border-t pt-5">
                <span className="font-medium">{weekly ? 'Per lesson' : 'Total'}</span>
                <span className="num font-display text-2xl font-medium">{priceShort(bookingDetails.price, currency)}</span>
              </div>

              <div className="mt-5 space-y-2">
                <p className="text-sm font-medium">Payment</p>
                {defaultCard ? (
                  <div className="space-y-2" role="radiogroup" aria-label="Payment">
                    <PayOption
                      selected={payWith === 'card'}
                      onSelect={() => setPayWith('card')}
                      title="Charge my card after the lesson"
                      body={`${cardLabel(defaultCard)} · nothing to pay now`}
                      icon={<CreditCard className="h-4 w-4" />}
                    />
                    <PayOption
                      selected={payWith === 'prepay'}
                      onSelect={() => setPayWith('prepay')}
                      title="Pay now instead"
                      body={payNowMethods(currency)}
                    />
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    Pay with {payNowMethods(currency).toLowerCase()}. The teacher is paid after the lesson.{' '}
                    <Link href="/parent/payment-methods" className="font-medium text-primary underline-offset-4 hover:underline">Save a card</Link>{' '}
                    to be charged automatically after each lesson instead.
                  </p>
                )}
              </div>

              {canRepeat && !bookedClassId && (
                <div className={`mt-4 rounded-xl border p-4 transition-colors ${repeatWeeks !== null ? 'border-primary/40 bg-primary-soft/50' : ''}`}>
                  <label className="flex cursor-pointer items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
                      checked={repeatWeeks !== null}
                      onChange={e => setRepeatWeeks(e.target.checked ? 0 : null)}
                    />
                    <span>
                      <span className="flex items-center gap-1.5 font-medium"><Repeat className="h-4 w-4" /> Repeat weekly</span>
                      <span className="mt-0.5 block text-muted-foreground">
                        {selectedStart
                          ? `Every ${formatWeekday(selectedStart)} at ${formatTime(selectedStart)}, charged after each lesson`
                          : 'Same day and time every week, charged after each lesson'}
                      </span>
                    </span>
                  </label>
                  <AnimatePresence initial={false}>
                    {repeatWeeks !== null && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                        transition={easeOut} className="overflow-hidden">
                        <Select value={String(repeatWeeks)} onValueChange={v => setRepeatWeeks(Number(v))}>
                          <SelectTrigger className="mt-3" aria-label="How many weeks">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="0">Until I stop them</SelectItem>
                            <SelectItem value="4">For 4 weeks</SelectItem>
                            <SelectItem value="8">For 8 weeks</SelectItem>
                            <SelectItem value="12">For 12 weeks (a term)</SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="mt-2 text-xs text-muted-foreground">Pause or stop any time from Lessons.</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              <div className="mt-5 empty:hidden">
                <StagedProgress active={bookingInProgress} steps={weekly ? SERIES_STEPS : BOOKING_STEPS} />
              </div>

              <Button
                size="lg"
                className="mt-5 w-full"
                onClick={handleBookClass}
                disabled={
                  bookingInProgress ||
                  hasOutstanding ||
                  !!confirmedOnCard ||
                  !!seriesBooked ||
                  (!bookedClassId && !bookingDetails.studentId) ||
                  !bookingDetails.subject ||
                  !bookingDetails.timeSlot
                }
              >
                {bookingInProgress
                  ? 'Booking…'
                  : confirmedOnCard || seriesBooked
                    ? 'Booked'
                    : bookedClassId
                      ? 'Pay now'
                      : weekly
                        ? 'Book weekly lessons'
                        : defaultCard && payWith === 'card' ? 'Book lesson' : 'Book and pay'}
              </Button>
              {!done && !bookedClassId && defaultCard && payWith === 'card' && (
                <p className="mt-3 text-center text-xs text-muted-foreground">You won&apos;t be charged until the lesson is done.</p>
              )}
            </div>
          </aside>
        </div>
      )}

      <PaymentPicker
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        classId={bookedClassId}
        amount={bookingDetails.price}
        currency={currency}
        description={`${bookingDetails.subject} with ${teacher?.first_name ?? ''} ${teacher?.last_name ?? ''}. Your lesson is reserved; pay now to confirm it.`}
      />
    </div>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="p-5 sm:p-6">
      <h2 className="mb-4 flex items-center gap-3 font-sans text-base font-semibold tracking-normal">
        <span className="num flex h-6 w-6 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-muted-foreground">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function SummaryRow({ label, value, placeholder }: { label: string; value: string | null; placeholder?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={`num text-right ${value ? 'font-medium' : 'text-muted-foreground/70'}`}>{value || placeholder}</dd>
    </div>
  )
}

function PayOption({ selected, onSelect, title, body, icon }: {
  selected: boolean
  onSelect: () => void
  title: string
  body: string
  icon?: React.ReactNode
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition-colors ${selected ? 'border-primary bg-primary-soft/50 ring-1 ring-primary' : 'hover:border-foreground/30'}`}
    >
      <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${selected ? 'border-primary' : 'border-input'}`}>
        {selected && <span className="h-2 w-2 rounded-full bg-primary" />}
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 font-medium">{icon}{title}</span>
        <span className="block text-muted-foreground">{body}</span>
      </span>
    </button>
  )
}

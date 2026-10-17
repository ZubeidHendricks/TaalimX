'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/components/ui/use-toast'
import { Skeleton } from '@/components/motion/Skeleton'
import { Search, Star, MapPin, ShieldCheck, GraduationCap, ArrowRight, Globe2 } from 'lucide-react'
import axios from 'axios'
import { Avatar, EmptyState, PageHeader, priceShort } from '../_ui'
import { deviceTimezone, formatTime, timezoneCity } from '@/lib/time'

interface Teacher {
  id: number
  first_name: string
  last_name: string
  email?: string
  bio?: string
  subjects: string[]
  experience_years: number | string
  rating: number | string | null
  total_classes: number | string
  hourly_rate: number | string
  currency: string
  timezone?: string | null
  lesson_duration_minutes?: number
  location?: string
  qualifications: Array<{
    institution: string
    qualification: string
    year_completed: number
  }>
}

export default function TeacherSearch() {
  const router = useRouter()
  const { toast } = useToast()
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [filters, setFilters] = useState({
    search: '',
    subject: '',
    minRate: '',
    maxRate: '',
    location: '',
    sortBy: 'rating'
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
    searchTeachers()
  }, [])

  const searchTeachers = async () => {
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
        `${process.env.NEXT_PUBLIC_API_URL}/api/search/teachers?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )

      // The API returns { teachers, pagination }; older versions returned a bare array
      const data = response.data
      setTeachers(Array.isArray(data) ? data : data?.teachers || [])
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to search teachers',
        variant: 'destructive'
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }))
  }

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    searchTeachers()
  }

  return (
    <div className="page">
      <PageHeader
        title="Find a teacher"
        subtitle="Every teacher here has been ID-checked and interviewed. Book a single lesson or a weekly slot."
      />

      {/* Filters */}
      <form
        onSubmit={handleSearch}
        className="mb-10 grid gap-4 rounded-2xl border bg-card p-4 shadow-card sm:grid-cols-2 sm:p-5 lg:grid-cols-12 lg:items-end"
      >
        <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
          <Label htmlFor="search" className="text-xs text-muted-foreground">Teacher</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="search"
              placeholder="Search by name"
              value={filters.search}
              onChange={(e) => handleFilterChange('search', e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        <div className="space-y-1.5 lg:col-span-2">
          <Label htmlFor="subject" className="text-xs text-muted-foreground">Subject</Label>
          <Select value={filters.subject} onValueChange={(value) => handleFilterChange('subject', value)}>
            <SelectTrigger id="subject">
              <SelectValue placeholder="Any subject" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any subject</SelectItem>
              {subjects.map(subject => (
                <SelectItem key={subject} value={subject}>{subject}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 lg:col-span-2">
          <Label htmlFor="location" className="text-xs text-muted-foreground">Area</Label>
          <Input
            id="location"
            placeholder="City or area"
            value={filters.location}
            onChange={(e) => handleFilterChange('location', e.target.value)}
          />
        </div>

        <div className="space-y-1.5 lg:col-span-2">
          <Label className="text-xs text-muted-foreground">Price per lesson</Label>
          <div className="flex gap-2">
            <Input
              type="number"
              inputMode="numeric"
              aria-label="Minimum price"
              placeholder="Min"
              value={filters.minRate}
              onChange={(e) => handleFilterChange('minRate', e.target.value)}
            />
            <Input
              type="number"
              inputMode="numeric"
              aria-label="Maximum price"
              placeholder="Max"
              value={filters.maxRate}
              onChange={(e) => handleFilterChange('maxRate', e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5 lg:col-span-2">
          <Label htmlFor="sortBy" className="text-xs text-muted-foreground">Sort by</Label>
          <Select value={filters.sortBy} onValueChange={(value) => handleFilterChange('sortBy', value)}>
            <SelectTrigger id="sortBy">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="rating">Highest rated</SelectItem>
              <SelectItem value="price_low">Price: low to high</SelectItem>
              <SelectItem value="price_high">Price: high to low</SelectItem>
              <SelectItem value="experience">Most experienced</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button type="submit" className="h-11 sm:col-span-2 lg:col-span-1">
          <span className="lg:sr-only">Search</span>
          <Search className="hidden lg:block" />
        </Button>
      </form>

      {/* Results */}
      {isLoading ? (
        <div className="space-y-4" role="status" aria-label="Loading teachers">
          {[0, 1, 2].map(i => <Skeleton key={i} className="h-44 w-full rounded-2xl" />)}
        </div>
      ) : teachers.length === 0 ? (
        <EmptyState
          title="No teachers match those filters"
          body="Try a different subject, or widen the price range."
          action={
            <Button
              variant="outline"
              onClick={() => {
                setFilters({ search: '', subject: '', minRate: '', maxRate: '', location: '', sortBy: 'rating' })
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          <p className="mb-4 text-sm text-muted-foreground">
            <span className="num font-medium text-foreground">{teachers.length}</span> teacher{teachers.length === 1 ? '' : 's'} available
          </p>
          <ul className="space-y-4">
            {teachers.map((teacher) => (
              <TeacherRow key={teacher.id} teacher={teacher} />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function TeacherRow({ teacher }: { teacher: Teacher }) {
  const name = `${teacher.first_name} ${teacher.last_name}`
  const lessons = Number(teacher.total_classes) || 0
  const rating = teacher.rating !== null && teacher.rating !== undefined ? Number(teacher.rating) : NaN
  const years = Number(teacher.experience_years) || 0
  const qual = teacher.qualifications?.[0]
  const bookHref = `/parent/book-class?teacher=${teacher.id}`

  return (
    <li className="group relative rounded-2xl border bg-card p-5 shadow-card transition-[box-shadow,border-color] duration-200 hover:border-foreground/15 hover:shadow-lift sm:p-6">
      <div className="flex flex-col gap-5 md:flex-row md:items-start">
        <Avatar name={name} size="lg" className="h-16 w-16 text-2xl" />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="font-sans text-lg font-semibold tracking-normal">
              <Link href={bookHref} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none">
                {name}
              </Link>
            </h2>
            <ShieldCheck className="h-4 w-4 text-success" aria-label="Verified teacher" />
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {lessons > 0 && !Number.isNaN(rating) && rating > 0 ? (
              <span className="inline-flex items-center gap-1 text-foreground">
                <Star className="h-3.5 w-3.5 fill-gold text-gold" />
                <span className="num font-medium">{rating.toFixed(1)}</span>
                <span className="text-muted-foreground">· {lessons} lesson{lessons === 1 ? '' : 's'}</span>
              </span>
            ) : (
              <Badge variant="gold">New on TaalimX</Badge>
            )}
            {years > 0 && <span>{years} years teaching</span>}
            {teacher.timezone && teacher.timezone !== deviceTimezone() && (
              <span className="inline-flex items-center gap-1">
                <Globe2 className="h-3.5 w-3.5" />{timezoneCity(teacher.timezone)} · <span className="num">{formatTime(new Date(), teacher.timezone)}</span> there now
              </span>
            )}
            {teacher.location && (
              <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{teacher.location}</span>
            )}
          </div>

          {teacher.bio && <p className="mt-3 line-clamp-2 max-w-2xl leading-relaxed text-foreground/80">{teacher.bio}</p>}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {teacher.subjects.map((subject) => (
              <Badge key={subject} variant="secondary" className="px-3 py-1 text-[13px] font-normal">{subject}</Badge>
            ))}
          </div>

          {qual && (
            <p className="mt-3 flex items-center gap-1.5 text-sm text-muted-foreground">
              <GraduationCap className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {qual.qualification}, {qual.institution}
                {teacher.qualifications.length > 1 && ` · +${teacher.qualifications.length - 1} more`}
              </span>
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-4 border-t pt-4 md:w-44 md:flex-col md:items-end md:border-0 md:pt-0">
          <div className="md:text-right">
            <p className="num font-display text-2xl font-medium leading-none">{priceShort(teacher.hourly_rate, teacher.currency)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              per {teacher.lesson_duration_minutes || 60}-min lesson
            </p>
          </div>
          <Button asChild className="relative z-10 md:mt-4 md:w-full">
            <Link href={bookHref}>
              Book <ArrowRight />
            </Link>
          </Button>
        </div>
      </div>
    </li>
  )
}

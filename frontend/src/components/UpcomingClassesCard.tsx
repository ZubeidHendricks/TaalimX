'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, MapPin, Video } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import JoinClassButton from '@/components/JoinClassButton'
import { Skeleton } from '@/components/motion/Skeleton'
import { DateBlock, EmptyState, SectionHeader } from '@/app/parent/_ui'
import { api } from '@/lib/api'
import { formatDay, formatTime } from '@/lib/time'

interface UpcomingClass {
  id: number
  subject: string
  start_time: string
  end_time: string
  status: string
  billing_mode?: string
  delivery_mode?: string
  student_first_name: string
  teacher_first_name: string
  teacher_last_name: string
}

// Parent's next confirmed classes, with a Join button once the classroom opens.
export default function UpcomingClassesCard() {
  const [classes, setClasses] = useState<UpcomingClass[] | null>(null)

  useEffect(() => {
    api.get<UpcomingClass[]>('/api/classes?status=confirmed')
      .then(rows => setClasses(
        rows
          .filter(c => new Date(c.end_time).getTime() + 30 * 60_000 > Date.now())
          .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
          .slice(0, 5)
      ))
      .catch(() => setClasses([]))
  }, [])

  if (classes === null) {
    return (
      <section>
        <Skeleton className="mb-4 h-6 w-40" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </section>
    )
  }

  if (classes.length === 0) {
    return (
      <section>
        <SectionHeader title="Upcoming lessons" />
        <EmptyState
          title="Nothing booked yet"
          body="Pick a teacher and a time that suits your family. Lessons you book show up here."
          action={<Button asChild><Link href="/parent/teachers">Find a teacher</Link></Button>}
        />
      </section>
    )
  }

  const [next, ...rest] = classes
  const place = (c: UpcomingClass) => (c.delivery_mode === 'in_person' ? 'At home' : 'Online')

  return (
    <section>
      <SectionHeader
        title="Upcoming lessons"
        action={
          <Link href="/parent/classes" className="group inline-flex items-center gap-1 text-sm font-medium text-primary">
            All lessons <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        }
      />

      {/* The next lesson gets the spotlight */}
      <div className="rounded-2xl border bg-card p-5 shadow-card sm:p-6">
        <div className="flex items-start gap-5">
          <DateBlock date={next.start_time} size="lg" className="border-primary/15 bg-primary-soft" />
          <div className="min-w-0 flex-1">
            <p className="eyebrow text-primary">Next lesson</p>
            <p className="mt-1.5 font-display text-2xl font-medium leading-tight">{next.subject}</p>
            <p className="mt-1 text-muted-foreground">
              {next.student_first_name} with {next.teacher_first_name} {next.teacher_last_name}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
              <span className="num font-medium">{formatDay(next.start_time)} · {formatTime(next.start_time)}</span>
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                {next.delivery_mode === 'in_person' ? <MapPin className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
                {place(next)}
              </span>
              {next.billing_mode === 'pay_after' && <Badge variant="secondary">Card charged after</Badge>}
            </div>
          </div>
          <div className="hidden shrink-0 sm:block">
            <JoinClassButton classItem={next} size="default" />
          </div>
        </div>
        <div className="mt-4 sm:hidden">
          <JoinClassButton classItem={next} size="default" />
        </div>
      </div>

      {rest.length > 0 && (
        <ul className="mt-3 divide-y rounded-2xl border bg-card shadow-card">
          {rest.map(c => (
            <li key={c.id} className="flex items-center gap-4 px-5 py-4">
              <DateBlock date={c.start_time} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {c.subject} <span className="font-normal text-muted-foreground">· {c.student_first_name} with {c.teacher_first_name}</span>
                </p>
                <p className="num text-sm text-muted-foreground">
                  {formatTime(c.start_time)} · {place(c)}
                </p>
              </div>
              <JoinClassButton classItem={c} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

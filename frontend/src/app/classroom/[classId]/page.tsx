'use client'

import { useCallback, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useParams, useRouter } from 'next/navigation'
import { format, formatDistanceToNowStrict } from 'date-fns'
import { ArrowLeft, Clock, Loader2, LogOut, Video, VideoOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LogoMark } from '@/components/brand/Logo'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import { withTeacherOrParentAuth } from '@/middleware/withAuth'

const ClassroomRoom = dynamic(() => import('@/components/classroom/ClassroomRoom'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-white">
      <Loader2 className="h-8 w-8 animate-spin" />
    </div>
  )
})

interface JoinResponse {
  url: string
  token: string
  room: string
  role: 'teacher' | 'parent' | 'admin'
  displayName: string
  class: { id: number; subject: string; startTime: string; endTime: string; teacherName: string; studentName: string }
  closesAt: string
}

type JoinError = { status: number; message: string; opensAt?: string; closesAt?: string }

function Classroom() {
  const params = useParams<{ classId: string }>()
  const router = useRouter()
  const [session, setSession] = useState<JoinResponse | null>(null)
  const [error, setError] = useState<JoinError | null>(null)
  const [joining, setJoining] = useState(true)
  const [, setTick] = useState(0)

  const backToClasses = useCallback(() => {
    const role = (() => {
      try { return JSON.parse(localStorage.getItem('user') || '{}').role } catch { return null }
    })()
    router.push(role === 'teacher' ? '/teacher/classes' : '/parent/classes')
  }, [router])

  const join = useCallback(async () => {
    setJoining(true)
    setError(null)
    try {
      setSession(await api.post<JoinResponse>(`/api/classes/${params.classId}/join`))
    } catch (err: any) {
      setError({
        status: err?.response?.status || 0,
        message: err?.response?.data?.error || 'Could not join the classroom',
        opensAt: err?.response?.data?.opensAt,
        closesAt: err?.response?.data?.closesAt
      })
    } finally {
      setJoining(false)
    }
  }, [params.classId])

  useEffect(() => {
    join()
  }, [join])

  // Classroom not open yet: count down and join automatically when it opens
  useEffect(() => {
    if (!error?.opensAt) return
    const opensAt = new Date(error.opensAt).getTime()
    if (opensAt <= Date.now()) return
    const interval = setInterval(() => {
      setTick(t => t + 1)
      if (Date.now() >= opensAt) {
        clearInterval(interval)
        join()
      }
    }, 1000)
    return () => clearInterval(interval)
  }, [error?.opensAt, join])

  if (session) {
    return (
      <div className="flex h-[100dvh] flex-col bg-[hsl(160_14%_7%)] text-[hsl(40_25%_94%)]">
        <header className="flex items-center justify-between gap-4 border-b border-white/10 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <LogoMark className="h-6 w-6 shrink-0 text-[hsl(152_40%_62%)]" />
            <div className="min-w-0">
              <p className="truncate font-medium">{session.class.subject}</p>
              <p className="num truncate text-xs text-white/60">
                {session.class.teacherName} with {session.class.studentName} ·{' '}
                {format(new Date(session.class.startTime), 'HH:mm')}–{format(new Date(session.class.endTime), 'HH:mm')}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[hsl(4_72%_60%)]" /> Live
            </span>
            <Button size="sm" onClick={backToClasses}
              className="bg-[hsl(4_70%_44%)] text-white shadow-none hover:bg-[hsl(4_70%_40%)]">
              <LogOut /> Leave
            </Button>
          </div>
        </header>
        <div className="min-h-0 flex-1">
          <ClassroomRoom serverUrl={session.url} token={session.token} onLeave={backToClasses} />
        </div>
      </div>
    )
  }

  const opensIn = error?.opensAt && new Date(error.opensAt) > new Date()
    ? formatDistanceToNowStrict(new Date(error.opensAt))
    : null

  const title = joining
    ? 'Joining the classroom…'
    : opensIn
      ? `Classroom opens in ${opensIn}`
      : error?.status === 503
        ? 'Online classrooms aren’t available yet'
        : 'Can’t join this lesson'

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <header className="container flex h-16 items-center justify-between">
        <LogoMark className="h-7 w-7 text-primary" />
        <Button variant="ghost" size="sm" onClick={backToClasses}>
          <ArrowLeft /> Back to lessons
        </Button>
      </header>

      <div className="flex flex-1 items-center justify-center px-5 pb-24">
        <div className="w-full max-w-md rounded-2xl border bg-card p-8 text-center shadow-lift">
          <span className={cn(
            'mx-auto flex h-14 w-14 items-center justify-center rounded-full',
            joining || opensIn ? 'bg-primary-soft text-primary' : error ? 'bg-secondary text-muted-foreground' : 'bg-primary-soft text-primary'
          )}>
            {joining ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : opensIn ? (
              <Clock className="h-6 w-6" />
            ) : error ? (
              <VideoOff className="h-6 w-6" />
            ) : (
              <Video className="h-6 w-6" />
            )}
          </span>
          <h1 className="mt-5 text-2xl font-medium">{title}</h1>
          {!joining && error && (
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
              {opensIn && error.opensAt
                ? `You can join from ${format(new Date(error.opensAt), 'HH:mm')}, 15 minutes before the lesson starts. This page connects by itself.`
                : error.status === 503
                  ? 'The video service hasn’t been set up yet. Please contact TaalimX support.'
                  : error.message}
            </p>
          )}
          {!joining && error && !opensIn && error.status !== 503 && (
            <Button className="mt-6" onClick={join}>Try again</Button>
          )}
        </div>
      </div>
    </div>
  )
}

export default withTeacherOrParentAuth(Classroom)

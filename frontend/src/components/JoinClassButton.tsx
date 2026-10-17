'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { format, isSameDay } from 'date-fns'
import { Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { classroomWindow } from '@/lib/api'

interface JoinClassButtonProps {
  classItem: {
    id: number
    status: string
    start_time: string
    end_time: string
    delivery_mode?: string | null
  }
  size?: 'sm' | 'default'
}

// Shows "Join class" while the online classroom is open (15 min before → 30 min after),
// "Opens at HH:mm" before that, and nothing for in-person, unpaid or finished classes.
export default function JoinClassButton({ classItem, size = 'sm' }: JoinClassButtonProps) {
  const [, setTick] = useState(0)

  // Re-evaluate every 30s so the button appears without a refresh
  useEffect(() => {
    const interval = setInterval(() => setTick(t => t + 1), 30_000)
    return () => clearInterval(interval)
  }, [])

  if (classItem.status !== 'confirmed') return null
  if ((classItem.delivery_mode || 'online') !== 'online') return null

  const { opensAt, isOpen, isPast } = classroomWindow(classItem.start_time, classItem.end_time)
  if (isPast) return null

  if (!isOpen) {
    return (
      <span className="num inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Video className="h-3.5 w-3.5" />
        Opens at {isSameDay(opensAt, new Date()) ? format(opensAt, 'HH:mm') : format(opensAt, 'd MMM HH:mm')}
      </span>
    )
  }

  return (
    <Button asChild size={size}>
      <Link href={`/classroom/${classItem.id}`}>
        <span className="relative flex h-2 w-2" aria-hidden>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-75 motion-reduce:animate-none" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-gold" />
        </span>
        Join class
      </Link>
    </Button>
  )
}

'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { formatDistanceToNow } from 'date-fns'
import { Bell, BellRing, CalendarCheck, CalendarX, CheckCheck, CreditCard, Wallet, Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/motion/Skeleton'
import { api } from '@/lib/api'
import { spring } from '@/lib/motion'
import { cn } from '@/lib/utils'

export type AppNotification = {
  id: number
  type: string
  title: string
  body: string
  link: string | null
  data: Record<string, unknown>
  createdAt: string
  readAt: string | null
}

const POLL_MS = 60_000

function iconFor(type: string) {
  if (type.includes('cancel') || type === 'series_skipped' || type === 'series_paused') return CalendarX
  if (type === 'charge_failed') return CreditCard
  if (type === 'payout_paid') return Wallet
  if (type === 'class_reminder') return BellRing
  return CalendarCheck
}

export function NotificationBell() {
  const router = useRouter()
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<AppNotification[] | null>(null)

  const refreshCount = useCallback(async () => {
    try {
      const { unread } = await api.get<{ unread: number }>('/api/notifications/unread-count')
      setUnread(unread)
    } catch {
      /* signed out or offline: keep the last count */
    }
  }, [])

  // Poll only while the tab is visible
  useEffect(() => {
    refreshCount()
    let timer: ReturnType<typeof setInterval> | null = null
    const start = () => { if (!timer) timer = setInterval(refreshCount, POLL_MS) }
    const stop = () => { if (timer) { clearInterval(timer); timer = null } }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshCount()
        start()
      } else {
        stop()
      }
    }
    if (document.visibilityState === 'visible') start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [refreshCount])

  const load = useCallback(async () => {
    try {
      const data = await api.get<{ items: AppNotification[]; unread: number }>('/api/notifications?limit=20')
      setItems(data.items)
      setUnread(data.unread)
    } catch {
      setItems([])
    }
  }, [])

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    if (next) load()
  }

  const markAllRead = async () => {
    setItems(prev => prev?.map(n => ({ ...n, readAt: n.readAt || new Date().toISOString() })) ?? prev)
    setUnread(0)
    await api.post('/api/notifications/read-all').catch(() => refreshCount())
  }

  const openItem = async (n: AppNotification) => {
    setOpen(false)
    if (!n.readAt) {
      setUnread(u => Math.max(0, u - 1))
      setItems(prev => prev?.map(x => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)) ?? prev)
      api.post(`/api/notifications/${n.id}/read`).catch(() => {})
    }
    if (n.link) router.push(n.link)
  }

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative text-muted-foreground hover:text-foreground" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Bell className="h-5 w-5" />
          <AnimatePresence>
            {unread > 0 && (
              <motion.span
                key="badge"
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                transition={spring}
                className="num absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground ring-2 ring-background"
              >
                {unread > 9 ? '9+' : unread}
              </motion.span>
            )}
          </AnimatePresence>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-[min(24rem,calc(100vw-2rem))] overflow-hidden p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="font-display text-lg font-medium">Notifications</p>
          <div className="flex items-center gap-1">
            {unread > 0 && (
              <Button variant="ghost" size="sm" className="h-8 px-2.5 text-xs" onClick={markAllRead}>
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label="Notification settings"
              onClick={() => { setOpen(false); router.push('/account/notifications') }}>
              <Settings className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="max-h-[26rem] overflow-y-auto">
          {items === null ? (
            <div className="space-y-2 p-3">
              {[0, 1, 2].map(i => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
            </div>
          ) : items.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                <Bell className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-medium">You&apos;re all caught up</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Bookings, reminders and payouts show up here.</p>
            </div>
          ) : (
            <ul className="divide-y">
              {items.map((n, i) => {
                const Icon = iconFor(n.type)
                return (
                  <motion.li
                    key={n.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...spring, delay: Math.min(i, 6) * 0.025 }}
                  >
                    <button
                      onClick={() => openItem(n)}
                      className={cn(
                        'flex w-full gap-3 px-4 py-3.5 text-left transition-colors duration-150 ease-out hover:bg-secondary/70 focus:bg-secondary/70 focus:outline-none',
                        !n.readAt && 'bg-primary-soft/40'
                      )}
                    >
                      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', n.type === 'charge_failed' ? 'text-destructive' : 'text-muted-foreground')} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className={cn('text-sm', !n.readAt ? 'font-semibold' : 'font-medium text-foreground/80')}>{n.title}</span>
                          {!n.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{n.body}</span>
                        <span className="mt-1.5 block text-[11px] text-muted-foreground">
                          {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
                        </span>
                      </span>
                    </button>
                  </motion.li>
                )
              })}
            </ul>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

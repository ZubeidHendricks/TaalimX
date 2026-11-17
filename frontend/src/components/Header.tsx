'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Menu, X, LogOut, KeyRound, Bell } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { NotificationBell } from '@/components/NotificationBell'
import { Logo } from '@/components/brand/Logo'
import { cn } from '@/lib/utils'

type NavItem = { href: string; label: string }

const NAV: Record<string, NavItem[]> = {
  parent: [
    { href: '/parent/dashboard', label: 'Home' },
    { href: '/parent/teachers', label: 'Find a teacher' },
    { href: '/parent/classes', label: 'Lessons' },
    { href: '/parent/payment-methods', label: 'Payments' },
  ],
  teacher: [
    { href: '/teacher/dashboard', label: 'Home' },
    { href: '/teacher/classes', label: 'Lessons' },
    { href: '/teacher/availability', label: 'Hours' },
    { href: '/teacher/payouts', label: 'Payouts' },
  ],
  admin: [
    { href: '/admin/dashboard', label: 'Dashboard' },
  ],
}

const initials = (first?: string, last?: string, email?: string) =>
  ((first?.[0] || '') + (last?.[0] || '')).toUpperCase() || (email?.[0] || '?').toUpperCase()

export function Header() {
  const { user, logout, isAuthenticated } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => setIsMenuOpen(false), [pathname])

  // The live classroom is a full-screen experience
  if (pathname?.startsWith('/classroom/')) return null

  const items = (user?.role && NAV[user.role]) || []
  const isActive = (href: string) => pathname === href || (href !== '/' && pathname?.startsWith(href + '/'))
  const u = user

  return (
    <header
      className={cn(
        'sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md transition-[border-color,box-shadow] duration-200 supports-[backdrop-filter]:bg-background/70',
        scrolled ? 'border-border shadow-[0_1px_0_hsl(var(--foreground)/0.02)]' : 'border-transparent'
      )}
    >
      <div className="container">
        <div className="flex h-16 items-center justify-between gap-6">
          <div className="flex items-center gap-10">
            <Logo href={isAuthenticated && items[0] ? items[0].href : '/'} />

            {isAuthenticated && (
              <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
                {items.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive(item.href) ? 'page' : undefined}
                    className={cn(
                      'relative rounded-full px-3.5 py-2 text-sm font-medium transition-colors',
                      isActive(item.href)
                        ? 'text-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {item.label}
                    {isActive(item.href) && (
                      <span className="absolute inset-x-3.5 -bottom-[13px] h-0.5 rounded-full bg-primary" />
                    )}
                  </Link>
                ))}
              </nav>
            )}
          </div>

          <div className="hidden items-center gap-2 md:flex">
            {isAuthenticated ? (
              <>
                <NotificationBell />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      aria-label="Account menu"
                      className="ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-primary text-[13px] font-semibold text-primary-foreground ring-offset-background transition-transform hover:scale-[1.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    >
                      {initials(u?.firstName, u?.lastName, user?.email)}
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-60">
                    <DropdownMenuLabel className="font-normal">
                      <div className="truncate text-sm font-medium">
                        {[u?.firstName, u?.lastName].filter(Boolean).join(' ') || 'My account'}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">{user?.email}</div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => router.push('/account/notifications')}>
                      <Bell className="mr-2 h-4 w-4" /> Notifications
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => router.push('/account/security')}>
                      <KeyRound className="mr-2 h-4 w-4" /> Password
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={logout} className="text-destructive focus:text-destructive">
                      <LogOut className="mr-2 h-4 w-4" /> Sign out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <>
                <Link href="/download" className="px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                  Get the app
                </Link>
                <Link href="/sign-up?role=teacher" className="px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                  Teach on TaalimX
                </Link>
                <Button asChild variant="ghost">
                  <Link href="/sign-in">Sign in</Link>
                </Button>
                <Button asChild>
                  <Link href="/sign-up?role=parent">Get started</Link>
                </Button>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 md:hidden">
            {isAuthenticated && <NotificationBell />}
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={isMenuOpen}
              className="rounded-full p-2 transition-transform duration-150 ease-out hover:bg-secondary active:scale-95"
            >
              {isMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>

      {isMenuOpen && (
        <div className="border-t bg-background md:hidden">
          <nav className="container space-y-1 py-4" aria-label="Mobile">
            {isAuthenticated ? (
              <>
                {items.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'block rounded-lg px-3 py-2.5 text-[15px] font-medium',
                      isActive(item.href) ? 'bg-primary-soft text-primary' : 'text-foreground hover:bg-secondary'
                    )}
                  >
                    {item.label}
                  </Link>
                ))}
                <div className="my-2 border-t" />
                <Link href="/account/notifications" className="block rounded-lg px-3 py-2.5 text-[15px] hover:bg-secondary">Notifications</Link>
                <Link href="/account/security" className="block rounded-lg px-3 py-2.5 text-[15px] hover:bg-secondary">Password</Link>
                <button onClick={logout} className="block w-full rounded-lg px-3 py-2.5 text-left text-[15px] text-destructive hover:bg-destructive-soft">
                  Sign out
                </button>
              </>
            ) : (
              <div className="grid gap-2 pt-1">
                <Button asChild size="lg"><Link href="/sign-up?role=parent">Get started</Link></Button>
                <Button asChild size="lg" variant="outline"><Link href="/sign-in">Sign in</Link></Button>
                <Link href="/download" className="py-2 text-center text-sm text-muted-foreground">Get the app</Link>
                <Link href="/sign-up?role=teacher" className="py-2 text-center text-sm text-muted-foreground">Teach on TaalimX</Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  )
}

'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { motion } from 'framer-motion'
import { spring } from '@/lib/motion'
import { cn } from '@/lib/utils'

const tabs = [
  { href: '/account/notifications', label: 'Notifications' },
  { href: '/account/security', label: 'Password' }
]

export function AccountNav() {
  const pathname = usePathname()
  return (
    <nav className="mb-8 flex gap-1 rounded-full bg-secondary p-1 sm:inline-flex">
      {tabs.map(tab => {
        const active = pathname === tab.href
        return (
          <Link key={tab.href} href={tab.href}
            className={cn('relative flex-1 rounded-full px-5 py-2 text-center text-sm font-medium transition-colors duration-150',
              active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}>
            {active && <motion.span layoutId="account-tab" transition={spring} className="absolute inset-0 rounded-full bg-card shadow-card" />}
            <span className="relative">{tab.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

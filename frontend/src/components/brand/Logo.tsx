import Link from 'next/link'
import { cn } from '@/lib/utils'

// Eight-point star (khatam) mark. Inherits colour from the text.
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn('h-7 w-7', className)}>
      <rect x="6.5" y="6.5" width="19" height="19" rx="2" fill="currentColor" />
      <rect x="6.5" y="6.5" width="19" height="19" rx="2" fill="currentColor" transform="rotate(45 16 16)" />
      <circle cx="16" cy="16" r="4.2" fill="hsl(var(--gold))" />
    </svg>
  )
}

export function Logo({ href = '/', className, inverted = false }: { href?: string; className?: string; inverted?: boolean }) {
  return (
    <Link
      href={href}
      aria-label="TaalimX home"
      className={cn('group inline-flex items-center gap-2.5', inverted ? 'text-primary-foreground' : 'text-primary', className)}
    >
      <LogoMark className="transition-transform duration-500 ease-out group-hover:rotate-45 motion-reduce:transition-none" />
      <span className={cn('font-display text-[22px] font-semibold leading-none tracking-display', inverted ? 'text-primary-foreground' : 'text-foreground')}>
        Taalim<span className={inverted ? 'text-gold' : 'text-primary'}>X</span>
      </span>
    </Link>
  )
}

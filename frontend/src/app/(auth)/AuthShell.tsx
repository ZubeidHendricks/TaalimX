import { ShieldCheck } from 'lucide-react'
import { LogoMark } from '@/components/brand/Logo'
import { cn } from '@/lib/utils'

type AuthShellProps = {
  title?: React.ReactNode
  subtitle?: React.ReactNode
  /** One calm line of reassurance shown on the green panel */
  aside?: React.ReactNode
  asideNote?: React.ReactNode
  children: React.ReactNode
  className?: string
}

// Split layout for auth screens: a quiet form column, and a deep-green panel on desktop.
export function AuthShell({
  title,
  subtitle,
  aside = <>Madrasa lessons with teachers who&rsquo;ve been checked, interviewed and approved.</>,
  asideNote = 'Every teacher is ID-checked and interviewed before their first lesson.',
  children,
  className,
}: AuthShellProps) {
  return (
    <div className="grid min-h-[calc(100vh-4rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)]">
      <div className="flex items-start justify-center px-5 pb-16 pt-10 sm:items-center sm:pt-12">
        <div className={cn('w-full max-w-[400px] animate-rise-in', className)}>
          {title && (
            <div className="mb-8">
              <h1 className="font-display text-[34px] font-medium leading-[1.1] tracking-display">{title}</h1>
              {subtitle && <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{subtitle}</p>}
            </div>
          )}
          {children}
        </div>
      </div>

      <aside aria-hidden="true" className="hidden p-4 pl-0 lg:block">
        <div className="relative flex h-full min-h-[560px] flex-col justify-between overflow-hidden rounded-[28px] bg-primary p-12 text-primary-foreground">
          <div className="bg-khatam absolute inset-0 opacity-[0.05] invert" />
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-primary-foreground/10" />
          <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full border border-primary-foreground/10" />

          <LogoMark className="relative h-10 w-10 text-primary-foreground/90" />

          <div className="relative max-w-md">
            <p className="font-display text-[40px] font-medium leading-[1.12] tracking-display">{aside}</p>
            <p className="mt-8 flex items-center gap-2.5 text-sm text-primary-foreground/70">
              <ShieldCheck className="h-4 w-4 text-gold" />
              {asideNote}
            </p>
          </div>
        </div>
      </aside>
    </div>
  )
}

// Inline notice used above auth forms (success / error states)
export function AuthNotice({ tone = 'success', icon, children }: { tone?: 'success' | 'warning' | 'destructive'; icon?: React.ReactNode; children: React.ReactNode }) {
  const tones = {
    success: 'border-success/20 bg-success-soft text-success',
    warning: 'border-warning/20 bg-warning-soft text-warning',
    destructive: 'border-destructive/20 bg-destructive-soft text-destructive',
  }
  return (
    <div className={cn('mb-6 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm animate-rise-in', tones[tone])}>
      {icon && <span className="mt-0.5 shrink-0 [&_svg]:h-4 [&_svg]:w-4">{icon}</span>}
      <span className="text-foreground/85">{children}</span>
    </div>
  )
}

// Centered status state (email sent, link expired, verified)
export function AuthStatus({ icon, tone = 'primary', title, children, actions }: {
  icon: React.ReactNode
  tone?: 'primary' | 'warning' | 'success'
  title: React.ReactNode
  children?: React.ReactNode
  actions?: React.ReactNode
}) {
  const tones = {
    primary: 'bg-primary-soft text-primary',
    warning: 'bg-warning-soft text-warning',
    success: 'bg-success-soft text-success',
  }
  return (
    <div>
      <div className={cn('flex h-14 w-14 items-center justify-center rounded-full animate-pop-in [&_svg]:h-6 [&_svg]:w-6', tones[tone])}>{icon}</div>
      <h1 className="mt-6 font-display text-[34px] font-medium leading-[1.1] tracking-display">{title}</h1>
      {children && <div className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{children}</div>}
      {actions && <div className="mt-8 flex flex-wrap items-center gap-3">{actions}</div>}
    </div>
  )
}

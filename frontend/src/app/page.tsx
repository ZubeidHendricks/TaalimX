'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Check, ShieldCheck, Video, Wallet, CalendarClock, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/brand/Logo'
import { useAuth } from '@/contexts/AuthContext'

const SUBJECTS = [
  { en: "Qur'an reading", ar: 'قراءة القرآن' },
  { en: 'Tajweed', ar: 'التجويد' },
  { en: 'Hifz', ar: 'الحفظ' },
  { en: 'Arabic', ar: 'العربية' },
  { en: 'Islamic studies', ar: 'الدراسات الإسلامية' },
  { en: 'Salah & duas', ar: 'الصلاة والدعاء' },
]

const STEPS = [
  { title: 'Tell us about your child', body: 'Add each child with their age and where they are with reading. It takes two minutes.' },
  { title: 'Choose a teacher and a time', body: 'Compare vetted teachers, see their real open hours in your own time zone, and book once or every week.' },
  { title: 'Learn, then pay', body: 'Join the class from the app or at home. Your card is only charged once the teacher marks it done.' },
]

const VETTING = [
  { title: 'Identity checked', body: 'Government ID or passport verified against the application.' },
  { title: 'Qualifications reviewed', body: 'Ijazah, certificates and teaching history are checked by our team.' },
  { title: 'Interviewed by our team', body: 'Every teacher speaks with us before they can accept a booking.' },
]

const FAQ = [
  { q: 'When is my card charged?', a: 'When you book, we place a hold on your saved card about a day before the lesson. The money only moves after the teacher marks the lesson as done. Cancelled lessons release the hold.' },
  { q: 'Are classes online or in person?', a: 'Both. Classes can run in the TaalimX classroom in your browser or the app, no downloads or links to share. Some teachers also teach at home in their area.' },
  { q: 'Can I book the same time every week?', a: 'Yes. Choose "Repeat weekly" when you book and we keep the next four weeks reserved for you. Pause or stop any time.' },
  { q: 'How are teachers paid?', a: 'Teachers earn on every completed lesson and are paid out by bank transfer in their own currency, or automatically via Stripe. TaalimX keeps a small platform fee.' },
]

export default function Home() {
  const { isAuthenticated, user, loading } = useAuth()
  const router = useRouter()

  // Signed-in people go straight to their home screen
  useEffect(() => {
    if (!loading && isAuthenticated && user?.role) router.replace(`/${user.role}/dashboard`)
  }, [loading, isAuthenticated, user?.role, router])

  return (
    <div className="overflow-x-clip">
      {/* Hero */}
      <section className="container grid items-center gap-14 pb-20 pt-10 md:pt-16 lg:grid-cols-[1.05fr_1fr] lg:gap-10 lg:pb-28">
        <div className="max-w-xl">
          <p className="eyebrow animate-rise-in">Qur&rsquo;an &amp; Arabic classes, wherever you are</p>
          <h1 className="mt-5 animate-rise-in font-display text-[44px] font-medium leading-[1.02] tracking-display text-foreground [animation-delay:60ms] sm:text-6xl lg:text-[68px]">
            Qur&rsquo;an and Arabic, taught by people you can{' '}
            <span className="relative whitespace-nowrap italic text-primary">
              trust
              <svg viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true" className="absolute -bottom-1.5 left-0 h-2.5 w-full text-gold">
                <path d="M2 8c22-5 50-7 116-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </span>
            .
          </h1>
          <p className="mt-6 max-w-lg animate-rise-in text-lg leading-relaxed text-muted-foreground [animation-delay:120ms]">
            Book vetted, interviewed teachers for your children. See real open times, join classes in our classroom or at home,
            and only pay once each class is done.
          </p>
          <div className="mt-9 flex animate-rise-in flex-wrap items-center gap-3 [animation-delay:180ms]">
            <Button asChild size="lg" className="group">
              <Link href="/sign-up?role=parent">
                Find a teacher
                <ArrowRight className="transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <a href="#how-it-works">How it works</a>
            </Button>
          </div>
          <ul className="mt-10 flex animate-rise-in flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground [animation-delay:240ms]">
            {['Every teacher interviewed', 'Pay after the lesson', 'Learn from anywhere'].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <Check className="h-4 w-4 text-success" strokeWidth={2.5} /> {t}
              </li>
            ))}
          </ul>
        </div>

        <HeroPreview />
      </section>

      {/* Subjects */}
      <section className="border-y bg-card">
        <div className="container flex flex-col gap-6 py-8 md:flex-row md:items-center md:gap-10">
          <p className="shrink-0 text-sm font-medium text-muted-foreground">What children learn</p>
          <ul className="flex flex-wrap gap-2.5">
            {SUBJECTS.map((s) => (
              <li key={s.en} className="flex items-center gap-2.5 rounded-full border bg-background px-4 py-2 text-sm">
                <span className="font-medium">{s.en}</span>
                <span lang="ar" dir="rtl" className="font-arabic text-[15px] leading-none text-primary/70">{s.ar}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="container scroll-mt-20 py-24 md:py-32">
        <div className="max-w-2xl">
          <p className="eyebrow">How it works</p>
          <h2 className="mt-4 text-4xl font-medium leading-tight md:text-5xl">From sign-up to first lesson in an evening.</h2>
        </div>
        <ol className="mt-16 grid gap-12 md:grid-cols-3 md:gap-10">
          {STEPS.map((step, i) => (
            <li key={step.title} className="relative border-t border-foreground/15 pt-8">
              <span className="font-display text-6xl font-light leading-none text-primary/25">{String(i + 1).padStart(2, '0')}</span>
              <h3 className="mt-6 text-2xl font-medium">{step.title}</h3>
              <p className="mt-3 leading-relaxed text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Vetting */}
      <section className="bg-secondary/60">
        <div className="container grid gap-14 py-24 md:py-32 lg:grid-cols-2 lg:gap-20">
          <div className="max-w-lg">
            <p className="eyebrow">Safety first</p>
            <h2 className="mt-4 text-4xl font-medium leading-tight md:text-5xl">Every teacher is vetted before they meet your child.</h2>
            <p className="mt-6 text-lg leading-relaxed text-muted-foreground">
              Teachers only appear on TaalimX once they&rsquo;ve shown us who they are, where they studied, and how they
              teach. You see their verified status on every profile.
            </p>
          </div>
          <ul className="divide-y rounded-2xl border bg-card shadow-card">
            {VETTING.map((v, i) => (
              <li key={v.title} className="flex gap-5 p-6">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                  <Check className="h-4 w-4" strokeWidth={3} />
                </span>
                <div>
                  <div className="flex items-baseline gap-3">
                    <h3 className="font-sans text-base font-semibold tracking-normal">{v.title}</h3>
                    <span className="text-xs text-muted-foreground num">Step {i + 1}</span>
                  </div>
                  <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">{v.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Payments + classroom */}
      <section className="container grid gap-6 py-24 md:grid-cols-3 md:py-32">
        <Feature
          icon={<Wallet className="h-5 w-5" />}
          title="Only pay for lessons that happen"
          body="Save a card once. We hold the amount before class and charge it after the teacher marks the lesson done."
        />
        <Feature
          icon={<Video className="h-5 w-5" />}
          title="A classroom built in"
          body="Join from the lesson page on any laptop or phone. No meeting links to chase, nothing to install."
        />
        <Feature
          icon={<CalendarClock className="h-5 w-5" />}
          title="The same slot, every week"
          body="Turn any booking into a weekly lesson. We keep the next four weeks reserved and remind you before each one."
        />
      </section>

      {/* Teachers band */}
      <section className="container pb-24 md:pb-32">
        <div className="relative overflow-hidden rounded-[28px] bg-primary px-7 py-14 text-primary-foreground md:px-14 md:py-20">
          <div aria-hidden="true" className="bg-khatam absolute inset-0 opacity-[0.07] invert" />
          <div className="relative grid gap-10 lg:grid-cols-[1.2fr_1fr] lg:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary-foreground/60">For teachers</p>
              <h2 className="mt-4 max-w-xl text-4xl font-medium leading-tight md:text-5xl">
                Teach the Qur&rsquo;an. Get paid for every lesson.
              </h2>
              <p className="mt-5 max-w-lg text-lg leading-relaxed text-primary-foreground/75">
                Set your own hours and price. Families book into your open times, and your earnings land after each
                completed class.
              </p>
            </div>
            <div className="flex flex-col gap-4 lg:items-end">
              <ul className="space-y-2 text-[15px] text-primary-foreground/85">
                {['Set your weekly hours in minutes', 'Teach online or at students’ homes', 'Paid in your own currency'].map((t) => (
                  <li key={t} className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-gold" strokeWidth={2.5} /> {t}
                  </li>
                ))}
              </ul>
              <Button asChild size="lg" className="mt-2 bg-primary-foreground text-primary shadow-none hover:bg-primary-foreground/90">
                <Link href="/sign-up?role=teacher">
                  Apply to teach <ArrowRight />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="container grid gap-12 pb-24 md:pb-32 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <p className="eyebrow">Questions</p>
          <h2 className="mt-4 text-4xl font-medium leading-tight">Good to know</h2>
        </div>
        <div className="divide-y border-y">
          {FAQ.map((item) => (
            <details key={item.q} className="group py-5 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-lg font-medium">
                {item.q}
                <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <p className="mt-3 max-w-2xl leading-relaxed text-muted-foreground">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="border-t bg-card">
        <div className="container flex flex-col gap-8 py-12 md:flex-row md:items-center md:justify-between">
          <div className="space-y-3">
            <Logo />
            <p className="max-w-sm text-sm text-muted-foreground">Qur&rsquo;an and Arabic teachers for families everywhere.</p>
          </div>
          <nav className="flex flex-wrap gap-x-8 gap-y-3 text-sm text-muted-foreground" aria-label="Footer">
            <Link href="/sign-up?role=parent" className="hover:text-foreground">Find a teacher</Link>
            <Link href="/sign-up?role=teacher" className="hover:text-foreground">Teach on TaalimX</Link>
            <Link href="/download" className="hover:text-foreground">Get the app</Link>
            <Link href="/sign-in" className="hover:text-foreground">Sign in</Link>
            <Link href="/support" className="hover:text-foreground">Help</Link>
            <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
          </nav>
        </div>
        <div className="container flex flex-col gap-4 border-t py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>&copy; {new Date().getFullYear()} TaalimX.</span>
          <div className="flex flex-wrap items-center gap-2" aria-label="Download the app">
            <span className="mr-1">Download the app</span>
            <a href="/download/android" download className="rounded-full border bg-background px-3.5 py-1.5 font-medium text-foreground transition-colors hover:border-foreground/30">
              Android
            </a>
            <a href="/download/ios" className="rounded-full border bg-background px-3.5 py-1.5 font-medium text-foreground transition-colors hover:border-foreground/30">
              iPhone
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}

function Feature({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="rounded-2xl border bg-card p-7 shadow-card">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary">{icon}</span>
      <h3 className="mt-6 text-xl font-medium">{title}</h3>
      <p className="mt-2 leading-relaxed text-muted-foreground">{body}</p>
    </div>
  )
}

// A composed, illustrative preview of the booking experience (not live data)
function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[520px] animate-rise-in [animation-delay:200ms] lg:mx-0 lg:justify-self-end" aria-hidden="true">
      <div className="absolute inset-x-6 inset-y-8 -z-10 overflow-hidden rounded-[32px] bg-primary md:inset-x-10">
        <div className="bg-khatam absolute inset-0 opacity-[0.09] invert" />
      </div>

      <div className="relative ml-auto w-[88%] rounded-2xl border bg-card p-5 shadow-pop">
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gold-soft font-display text-xl font-medium text-[hsl(30_60%_28%)]">A</div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="font-semibold">Ustadha Aisha</p>
              <ShieldCheck className="h-4 w-4 text-success" />
            </div>
            <p className="text-sm text-muted-foreground">Tajweed · Arabic · Hifz</p>
          </div>
          <p className="text-right">
            <span className="font-display text-xl font-medium num">$25</span>
            <span className="block text-xs text-muted-foreground">per lesson</span>
          </p>
        </div>
        <div className="mt-5">
          <p className="text-xs font-medium text-muted-foreground">Mon 20 Oct · Evening</p>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {['16:00', '16:30', '17:00', '18:00'].map((t, i) => (
              <span
                key={t}
                className={
                  'rounded-lg border py-2 text-center text-sm font-medium num ' +
                  (i === 3 ? 'border-primary bg-primary text-primary-foreground' : 'bg-background')
                }
              >
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="relative -mt-6 w-[80%] rounded-2xl border bg-card p-5 shadow-pop md:-mt-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-success-soft text-success">
            <Check className="h-4 w-4" strokeWidth={3} />
          </span>
          <div>
            <p className="text-sm font-semibold">Weekly lesson booked</p>
            <p className="text-sm text-muted-foreground">Adam · Mondays 18:00</p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between rounded-xl bg-secondary px-4 py-3 text-sm">
          <span className="text-muted-foreground">Charged after each lesson</span>
          <span className="font-medium num">Visa •• 4242</span>
        </div>
      </div>
    </div>
  )
}

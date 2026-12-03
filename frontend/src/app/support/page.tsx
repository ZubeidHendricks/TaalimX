import Link from 'next/link'
import type { Metadata } from 'next'
import { Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SUPPORT_EMAIL } from '@/lib/contact'

export const metadata: Metadata = {
  title: 'Help & support · TaalimX',
  description: 'Get help with bookings, payments, online classes and your TaalimX account.',
}

const FAQ = [
  {
    q: 'How do I book a class?',
    a: 'Sign in as a parent, add your child, then choose a teacher and an open time. You can book a single class or the same time every week.',
  },
  {
    q: 'When am I charged?',
    a: 'A hold is placed on your card when you book. You are only charged once the teacher marks the class as done. If a class is cancelled, the hold is released.',
  },
  {
    q: 'How do I join an online class?',
    a: 'Open the class in the app or on the website. The Join button appears 15 minutes before the class starts. Allow the camera and microphone when asked.',
  },
  {
    q: 'Can I cancel or move a class?',
    a: 'Yes. Open the class and choose Cancel. If you need a different time, cancel and book a new one, or message us and we will help.',
  },
  {
    q: 'I want to teach on TaalimX',
    a: 'Sign up as a teacher and complete your application. Our team checks your ID and qualifications and interviews you before you can accept bookings.',
  },
  {
    q: 'How do I delete my account?',
    a: `In the app, open Account and tap Delete account. On the website, go to Settings and choose Delete my account. Your personal details and your children’s profiles are removed straight away. Records of past payments are kept without your personal details, as the law requires. You can also email us and we’ll do it for you.`,
  },
]

export default function SupportPage() {
  return (
    <div className="container max-w-3xl pb-24 pt-10 md:pt-16">
      <p className="eyebrow">Support</p>
      <h1 className="mt-4 font-display text-4xl font-medium leading-tight tracking-display md:text-5xl">How can we help?</h1>
      <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
        Questions about a booking, a payment or the app? Write to us and a person on our team will reply, usually within
        one working day.
      </p>

      <div className="mt-8 flex flex-col gap-3 rounded-[24px] border bg-card p-7 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">Email</p>
          <p className="mt-1 break-all font-medium">{SUPPORT_EMAIL}</p>
        </div>
        <Button asChild size="lg">
          <a href={`mailto:${SUPPORT_EMAIL}?subject=TaalimX%20support`}>
            <Mail /> Email us
          </a>
        </Button>
      </div>

      <h2 className="mt-16 text-2xl font-medium">Common questions</h2>
      <div className="mt-6 divide-y border-y">
        {FAQ.map(item => (
          <details key={item.q} className="group py-5">
            <summary className="cursor-pointer list-none font-medium">{item.q}</summary>
            <p className="mt-3 leading-relaxed text-muted-foreground">{item.a}</p>
          </details>
        ))}
      </div>

      <p className="mt-10 text-sm text-muted-foreground">
        Read how we handle your information in our{' '}
        <Link href="/privacy" className="font-medium text-foreground underline underline-offset-4">privacy policy</Link>.
      </p>
    </div>
  )
}

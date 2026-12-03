import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { SUPPORT_EMAIL } from '@/lib/contact'

export const metadata: Metadata = {
  title: 'Privacy policy · TaalimX',
  description: 'What information TaalimX collects, why, who it is shared with, and your choices.',
}

const UPDATED = '3 December 2026'

const SECTIONS: Array<{ title: string; body: ReactNode }> = [
  {
    title: 'Who we are',
    body: (
      <p>
        TaalimX connects families with vetted Qur&rsquo;an and Arabic teachers for lessons online and at home. This policy
        covers the TaalimX website (taalimx.com) and the TaalimX apps for iPhone and Android.
      </p>
    ),
  },
  {
    title: 'What we collect',
    body: (
      <ul>
        <li><strong>Account details:</strong> your name, email address, phone number, password (stored only as a secure hash) and, if you give it, your address for home lessons.</li>
        <li><strong>Your children:</strong> parents add each child&rsquo;s name, date of birth, school, grade and reading level so a teacher can prepare. Children do not have their own accounts.</li>
        <li><strong>Teacher applications:</strong> ID or passport number, qualifications, CV, police clearance and similar documents, used only to vet teachers.</li>
        <li><strong>Bookings and payments:</strong> classes booked, times, prices and payment status. Card details are entered with our payment providers; we never see or store your full card number.</li>
        <li><strong>Online classes:</strong> when you join a class we record when you joined and left, to confirm the lesson took place. We do not record the video or audio of classes.</li>
        <li><strong>Usage:</strong> when you last signed in and were active, and basic technical logs (such as IP address and device type) to keep the service secure.</li>
      </ul>
    ),
  },
  {
    title: 'How we use it',
    body: (
      <ul>
        <li>To run your account, arrange lessons, and let teachers and parents contact each other about classes.</li>
        <li>To take payments, pay teachers and handle refunds.</li>
        <li>To vet teachers and keep children safe.</li>
        <li>To send you emails about your account and bookings, such as confirmations and reminders.</li>
        <li>To prevent fraud and fix problems.</li>
      </ul>
    ),
  },
  {
    title: 'What we don’t do',
    body: (
      <ul>
        <li>We do not sell your information.</li>
        <li>We do not show advertising or track you across other apps and websites.</li>
        <li>We do not use your children&rsquo;s information for anything other than their lessons.</li>
      </ul>
    ),
  },
  {
    title: 'Who we share it with',
    body: (
      <>
        <p>Only what each one needs to do its job:</p>
        <ul>
          <li><strong>Your teacher or parent:</strong> the other side of a booking sees the names and lesson details they need, and the address for home lessons.</li>
          <li><strong>Payment providers</strong> (PayFast, Stripe, PayPal) to take and refund payments.</li>
          <li><strong>Video provider</strong> (LiveKit) to run live online classes.</li>
          <li><strong>Hosting, database, file storage and email providers</strong> that run TaalimX for us.</li>
          <li><strong>Authorities</strong>, if the law requires it or to protect a child&rsquo;s safety.</li>
        </ul>
      </>
    ),
  },
  {
    title: 'How long we keep it',
    body: (
      <p>
        We keep your information while your account is open. When you delete your account we immediately remove your
        personal details and your children&rsquo;s profiles. Payment records are kept for as long as tax and accounting law requires,
        then deleted.
      </p>
    ),
  },
  {
    title: 'Your choices',
    body: (
      <ul>
        <li>You can see and change your details on your account page.</li>
        <li>You can ask us for a copy of your information, to correct it, or to delete it.</li>
        <li>You can delete your account at any time: in the app under Account → Delete account, or on the website under Settings. You can also email us at <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</li>
      </ul>
    ),
  },
  {
    title: 'Security',
    body: (
      <p>
        Information is sent over encrypted connections, passwords are hashed, and teacher documents are only available to
        our vetting team. No system is perfectly secure, so please use a strong password and keep it to yourself.
      </p>
    ),
  },
  {
    title: 'Changes and contact',
    body: (
      <p>
        If we change this policy we will update the date below and, for important changes, tell you by email. Questions?
        Write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>
    ),
  },
]

export default function PrivacyPage() {
  return (
    <div className="container max-w-3xl pb-24 pt-10 md:pt-16">
      <p className="eyebrow">Legal</p>
      <h1 className="mt-4 font-display text-4xl font-medium leading-tight tracking-display md:text-5xl">Privacy policy</h1>
      <p className="mt-4 text-muted-foreground">Last updated {UPDATED}</p>

      <div className="mt-10 space-y-10 leading-relaxed [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-4 [&_li]:pl-1 [&_p]:text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_ul]:text-muted-foreground">
        {SECTIONS.map(s => (
          <section key={s.title}>
            <h2 className="mb-3 text-xl font-medium">{s.title}</h2>
            {s.body}
          </section>
        ))}
      </div>
    </div>
  )
}

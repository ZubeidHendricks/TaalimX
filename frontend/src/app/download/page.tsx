import Link from 'next/link'
import type { Metadata } from 'next'
import { Download, Smartphone, ShieldCheck, Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ANDROID_VERSION, IOS_URL } from '@/lib/apps'

export const metadata: Metadata = {
  title: 'Get the app · TaalimX',
  description: 'Download the TaalimX app for Android and iPhone.',
}

const ANDROID_STEPS = [
  'Tap “Download for Android” on your phone.',
  'Open the downloaded file. If Android asks, allow your browser to install apps.',
  'Tap Install, then open TaalimX and sign in.',
]

export default function DownloadPage() {
  return (
    <div className="container max-w-5xl pb-24 pt-10 md:pt-16">
      <p className="eyebrow">Mobile apps</p>
      <h1 className="mt-4 font-display text-4xl font-medium leading-tight tracking-display md:text-5xl">
        TaalimX on your phone
      </h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
        Book lessons, pay, and join the online classroom from the app. Your account works on the website and the app.
      </p>

      <div className="mt-12 grid gap-6 md:grid-cols-2">
        <section className="flex flex-col rounded-[24px] border bg-card p-7 md:p-8" aria-labelledby="android">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Smartphone className="h-5 w-5" />
          </div>
          <h2 id="android" className="mt-5 text-2xl font-medium">Android</h2>
          <p className="mt-1 text-sm text-muted-foreground">Version {ANDROID_VERSION} · Android 8.0 or newer · about 50 MB</p>
          <ol className="mt-6 space-y-3 text-[15px] leading-relaxed">
            {ANDROID_STEPS.map((step, i) => (
              <li key={step} className="flex gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold">
                  {i + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
          <div className="mt-auto pt-8">
            <Button asChild size="lg" className="w-full sm:w-auto">
              <a href="/download/android" download>
                <Download /> Download for Android
              </a>
            </Button>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" /> Signed by TaalimX. Download it only from this page.
            </p>
          </div>
        </section>

        <section className="flex flex-col rounded-[24px] border bg-card p-7 md:p-8" aria-labelledby="iphone">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Smartphone className="h-5 w-5" />
          </div>
          <h2 id="iphone" className="mt-5 text-2xl font-medium">iPhone &amp; iPad</h2>
          <p className="mt-1 text-sm text-muted-foreground">iOS 17 or newer</p>
          {IOS_URL ? (
            <>
              <p className="mt-6 text-[15px] leading-relaxed">
                The iPhone app installs through Apple&rsquo;s TestFlight. Tap the button, install TestFlight if asked,
                then tap Install.
              </p>
              <div className="mt-auto pt-8">
                <Button asChild size="lg" className="w-full sm:w-auto">
                  <a href="/download/ios">
                    <Download /> Get it for iPhone
                  </a>
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-6 text-[15px] leading-relaxed">
                The iPhone app is with Apple for review. Until it&rsquo;s ready, everything works in Safari on this
                website.
              </p>
              <div className="mt-auto pt-8">
                <p className="mb-4 flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                  <Clock className="h-4 w-4" /> Coming soon
                </p>
                <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
                  <Link href="/sign-up?role=parent">Use TaalimX on the web</Link>
                </Button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

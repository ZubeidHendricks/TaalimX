'use client'

import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { BellRing, Mail, MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/components/ui/use-toast'
import { AccountNav } from '@/components/AccountNav'
import { SkeletonRows } from '@/components/motion/Skeleton'
import { withAuth } from '@/contexts/AuthContext'
import { api, apiError } from '@/lib/api'
import { easeOut } from '@/lib/motion'

type Preferences = {
  emailEnabled: boolean
  whatsappEnabled: boolean
  whatsappNumber: string | null
  remindersEnabled: boolean
  whatsappAvailable: boolean
}

function Row({ icon: Icon, title, description, children, htmlFor }: {
  icon: typeof Mail; title: string; description: string; children: React.ReactNode; htmlFor: string
}) {
  return (
    <div className="flex items-start gap-4 py-5">
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
      <div className="flex-1">
        <Label htmlFor={htmlFor} className="text-[15px] font-medium">{title}</Label>
        <p id={`${htmlFor}-desc`} className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  )
}

function NotificationSettings() {
  const { toast } = useToast()
  const [prefs, setPrefs] = useState<Preferences | null>(null)
  const [number, setNumber] = useState('')
  const [savingNumber, setSavingNumber] = useState(false)

  useEffect(() => {
    api.get<Preferences>('/api/notifications/preferences')
      .then(p => { setPrefs(p); setNumber(p.whatsappNumber || '') })
      .catch(err => toast({ title: 'Couldn’t load your settings', description: apiError(err, 'Please refresh the page.'), variant: 'destructive' }))
  }, [toast])

  // Optimistic toggle; rolls back if the API refuses
  const update = async (patch: Partial<Preferences>) => {
    if (!prefs) return
    const previous = prefs
    setPrefs({ ...prefs, ...patch })
    try {
      setPrefs(await api.put<Preferences>('/api/notifications/preferences', patch))
    } catch (err) {
      setPrefs(previous)
      toast({ title: 'Not saved', description: apiError(err), variant: 'destructive' })
    }
  }

  const toggleWhatsapp = (next: boolean) => {
    if (next && !prefs?.whatsappNumber && !number) {
      // Reveal the number field first
      setPrefs(p => (p ? { ...p, whatsappEnabled: true } : p))
      return
    }
    update(next && number && number !== prefs?.whatsappNumber ? { whatsappEnabled: true, whatsappNumber: number } : { whatsappEnabled: next })
  }

  const saveNumber = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingNumber(true)
    try {
      const saved = await api.put<Preferences>('/api/notifications/preferences', { whatsappNumber: number, whatsappEnabled: true })
      setPrefs(saved)
      setNumber(saved.whatsappNumber || '')
      toast({ title: 'WhatsApp on', description: `We'll message ${saved.whatsappNumber}.` })
    } catch (err) {
      toast({ title: 'Not saved', description: apiError(err), variant: 'destructive' })
    } finally {
      setSavingNumber(false)
    }
  }

  return (
    <div className="page max-w-2xl">
      <h1 className="page-title mb-6">Settings</h1>
      <AccountNav />
      <section className="rounded-2xl border bg-card px-6 pt-6 shadow-card">
        <h2 className="text-xl font-medium">Notifications</h2>
        <p className="mt-1 text-sm text-muted-foreground">Choose how we keep you up to date. Updates always appear under the bell too.</p>
        <div className="mt-2 pb-2">
          {!prefs ? (
            <SkeletonRows rows={3} />
          ) : (
            <div className="divide-y">
              <Row icon={Mail} htmlFor="email-pref" title="Email"
                description="Booking confirmations, receipts, payouts and account messages.">
                <Switch id="email-pref" aria-describedby="email-pref-desc" checked={prefs.emailEnabled}
                  onCheckedChange={v => update({ emailEnabled: v })} />
              </Row>
              <Row icon={BellRing} htmlFor="reminders-pref" title="Lesson reminders"
                description="A reminder the day before and an hour before each lesson.">
                <Switch id="reminders-pref" aria-describedby="reminders-pref-desc" checked={prefs.remindersEnabled}
                  onCheckedChange={v => update({ remindersEnabled: v })} />
              </Row>
              <div>
                <Row icon={MessageCircle} htmlFor="whatsapp-pref" title="WhatsApp"
                  description="Get the same updates on WhatsApp.">
                  <Switch id="whatsapp-pref" aria-describedby="whatsapp-pref-desc" checked={prefs.whatsappEnabled}
                    onCheckedChange={toggleWhatsapp} />
                </Row>
                {!prefs.whatsappAvailable && (
                  <p className="-mt-2 mb-5 ml-9 rounded-lg bg-secondary px-3 py-2 text-xs text-muted-foreground">
                    WhatsApp messages aren&apos;t switched on for TaalimX yet. You can save your number now and
                    you&apos;ll start receiving them as soon as they are.
                  </p>
                )}
                <AnimatePresence initial={false}>
                  {prefs.whatsappEnabled && (
                    <motion.form
                      onSubmit={saveNumber}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={easeOut}
                      className="overflow-hidden"
                    >
                      <div className="mb-5 ml-9 flex flex-col gap-2 sm:flex-row sm:items-end">
                        <div className="flex-1 space-y-1.5">
                          <Label htmlFor="whatsapp-number" className="text-xs text-muted-foreground">WhatsApp number</Label>
                          <Input id="whatsapp-number" type="tel" inputMode="tel" className="num" placeholder="+61 412 345 678" aria-describedby="whatsapp-help" autoComplete="tel"
                            value={number} onChange={e => setNumber(e.target.value)} required />
                        </div>
                        <Button type="submit" variant="outline" className="h-11" disabled={savingNumber || !number || number === prefs.whatsappNumber}>
                          {savingNumber ? 'Saving…' : prefs.whatsappNumber ? 'Update number' : 'Save number'}
                        </Button>
                      </div>
                      <p id="whatsapp-help" className="-mt-3 mb-5 ml-9 text-xs text-muted-foreground">
                        Include your country code, starting with +
                      </p>
                    </motion.form>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

export default withAuth(NotificationSettings)

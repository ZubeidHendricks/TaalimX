'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/use-toast'
import { Loader2 } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import { useCurrencies } from '@/lib/useCurrencies'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { LoadingRow, PROVIDER_LABELS } from './shared'

interface Settings {
  commission_rate: number
  default_lesson_price: number
  default_currency?: string
  enabled_payment_providers: string[]
  require_attendance_for_completion?: boolean | string
  min_attendance_minutes?: number
  hold_hours_before_class?: number
  max_charge_attempts?: number
}

const ALL_PROVIDERS = ['payfast', 'stripe', 'paypal']

export default function SettingsTab() {
  const { toast } = useToast()
  const [loaded, setLoaded] = useState(false)
  const [commissionPct, setCommissionPct] = useState('')
  const [defaultPrice, setDefaultPrice] = useState('')
  const [defaultCurrency, setDefaultCurrency] = useState('USD')
  const currencies = useCurrencies()
  const [providers, setProviders] = useState<string[]>([])
  const [requireAttendance, setRequireAttendance] = useState(true)
  const [minAttendance, setMinAttendance] = useState('10')
  const [holdHours, setHoldHours] = useState('24')
  const [maxAttempts, setMaxAttempts] = useState('4')
  const [saving, setSaving] = useState(false)

  const apply = (s: Settings) => {
    setCommissionPct(String(Math.round(Number(s.commission_rate) * 10000) / 100))
    setDefaultPrice(String(Number(s.default_lesson_price)))
    setDefaultCurrency(s.default_currency || 'USD')
    setProviders(s.enabled_payment_providers || [])
    setRequireAttendance(s.require_attendance_for_completion !== false && s.require_attendance_for_completion !== 'false')
    setMinAttendance(String(s.min_attendance_minutes ?? 10))
    setHoldHours(String(s.hold_hours_before_class ?? 24))
    setMaxAttempts(String(s.max_charge_attempts ?? 4))
  }

  useEffect(() => {
    api.get<Settings>('/api/admin/settings')
      .then(s => { apply(s); setLoaded(true) })
      .catch(error => toast({ title: 'Error', description: apiError(error, 'Failed to load settings'), variant: 'destructive' }))
  }, [toast])

  const save = async () => {
    const rate = Number(commissionPct) / 100
    if (!(rate >= 0 && rate <= 0.5)) {
      toast({ title: 'Invalid commission', description: 'Commission must be between 0% and 50%', variant: 'destructive' })
      return
    }
    if (providers.length === 0) {
      toast({ title: 'Invalid settings', description: 'Enable at least one payment method', variant: 'destructive' })
      return
    }
    const minutes = Number(minAttendance)
    const hours = Number(holdHours)
    const attempts = Number(maxAttempts)
    if (!(Number.isInteger(minutes) && minutes >= 1 && minutes <= 180) ||
        !(Number.isInteger(hours) && hours >= 1 && hours <= 144) ||
        !(Number.isInteger(attempts) && attempts >= 1 && attempts <= 10)) {
      toast({
        title: 'Invalid settings',
        description: 'Attendance 1–180 min, hold 1–144 hours, charge attempts 1–10 (whole numbers)',
        variant: 'destructive'
      })
      return
    }
    setSaving(true)
    try {
      const updated = await api.put<Settings>('/api/admin/settings', {
        commission_rate: rate,
        default_lesson_price: Number(defaultPrice),
        default_currency: defaultCurrency,
        enabled_payment_providers: providers,
        require_attendance_for_completion: requireAttendance,
        min_attendance_minutes: minutes,
        hold_hours_before_class: hours,
        max_charge_attempts: attempts
      })
      apply(updated)
      toast({ title: 'Settings saved', description: 'Commission changes apply to new payments only.' })
    } catch (error) {
      toast({ title: 'Error', description: apiError(error), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  if (!loaded) return <LoadingRow />

  const examplePrice = Number(defaultPrice) || 25
  const exampleFee = Math.round(examplePrice * (Number(commissionPct) || 0)) / 100

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader className="space-y-1 border-b px-6 py-5">
          <CardTitle className="font-sans text-[15px] font-semibold tracking-normal">Marketplace economics</CardTitle>
          <CardDescription className="text-[13px]">What TaalimX keeps from every lesson.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-5">
          <div className="space-y-2">
            <Label htmlFor="commission">Platform commission (%)</Label>
            <Input id="commission" type="number" min="0" max="50" step="0.5" value={commissionPct} onChange={e => setCommissionPct(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              On a {formatMoney(examplePrice, defaultCurrency)} lesson: TaalimX keeps {formatMoney(exampleFee, defaultCurrency)}, the teacher receives {formatMoney(examplePrice - exampleFee, defaultCurrency)}.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="defaultPrice">Default lesson price</Label>
            <Input id="defaultPrice" type="number" min="1" step="1" value={defaultPrice} onChange={e => setDefaultPrice(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              Used for teachers who haven&apos;t set their own price, in that teacher&apos;s currency.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="defaultCurrency">Default currency for new teachers</Label>
            <Select value={defaultCurrency} onValueChange={setDefaultCurrency}>
              <SelectTrigger id="defaultCurrency"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(currencies.some(c => c.code === defaultCurrency) ? currencies : [{ code: defaultCurrency, name: defaultCurrency, providers: [] }, ...currencies])
                  .map(c => <SelectItem key={c.code} value={c.code}>{c.code} · {c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Teachers can switch to their own currency at any time.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-1 border-b px-6 py-5">
          <CardTitle className="font-sans text-[15px] font-semibold tracking-normal">Payment methods</CardTitle>
          <CardDescription className="text-[13px]">Shown to parents at checkout. A method also needs its API keys configured on the server.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 pt-5">
          {ALL_PROVIDERS.map(p => (
            <label key={p} className="flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 transition-colors hover:bg-secondary/40 has-[:checked]:border-primary/40 has-[:checked]:bg-primary-soft/40">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[hsl(var(--primary))]"
                checked={providers.includes(p)}
                onChange={e => setProviders(prev => e.target.checked ? [...prev, p] : prev.filter(x => x !== p))}
              />
              <span className="font-medium">{PROVIDER_LABELS[p]}</span>
              <span className="text-xs text-muted-foreground ml-auto">
                {p === 'payfast' ? 'Rand (ZAR) only: cards, Instant EFT, SnapScan' : p === 'stripe' ? 'Cards in every currency' : 'PayPal wallet (USD, GBP, EUR, AUD and more)'}
              </span>
            </label>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-1 border-b px-6 py-5">
          <CardTitle className="font-sans text-[15px] font-semibold tracking-normal">Online classroom</CardTitle>
          <CardDescription className="text-[13px]">Attendance in the video classroom is the evidence a lesson happened.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-5">
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors hover:bg-secondary/40">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
              checked={requireAttendance}
              onChange={e => setRequireAttendance(e.target.checked)}
            />
            <span>
              <span className="text-sm font-medium">Require attendance before a teacher can complete an online class</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">Admins can still mark a class completed with a reason.</span>
            </span>
          </label>
          <div className="space-y-2">
            <Label htmlFor="minAttendance">Minimum minutes in the classroom (each side)</Label>
            <Input id="minAttendance" type="number" min="1" max="180" step="1" value={minAttendance}
              onChange={e => setMinAttendance(e.target.value)} disabled={!requireAttendance} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-1 border-b px-6 py-5">
          <CardTitle className="font-sans text-[15px] font-semibold tracking-normal">Card on file</CardTitle>
          <CardDescription className="text-[13px]">Parents with a saved card are charged after each class, like Uber.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-5">
          <div className="space-y-2">
            <Label htmlFor="holdHours">Place card hold this many hours before the class</Label>
            <Input id="holdHours" type="number" min="1" max="144" step="1" value={holdHours} onChange={e => setHoldHours(e.target.value)} />
            <p className="text-xs text-muted-foreground">Stripe cards only. Holds expire after about 7 days, so keep this under 144.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="maxAttempts">Charge attempts before giving up</Label>
            <Input id="maxAttempts" type="number" min="1" max="10" step="1" value={maxAttempts} onChange={e => setMaxAttempts(e.target.value)} />
            <p className="text-xs text-muted-foreground">Failed charges are retried after 1 hour, 1 day, then every 3 days. The parent can&apos;t book until it&apos;s paid.</p>
          </div>
        </CardContent>
      </Card>

      <div className="sticky bottom-4 z-10 flex items-center justify-between gap-4 rounded-full border bg-card/90 py-2 pl-5 pr-2 shadow-lift backdrop-blur lg:col-span-2">
        <p className="text-sm text-muted-foreground">Changes apply to new bookings and payouts.</p>
        <Button onClick={save} disabled={saving}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save settings
        </Button>
      </div>
    </div>
  )
}

'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/use-toast'
import { Banknote, CheckCircle, Landmark, Loader2, Wallet, Zap } from 'lucide-react'
import { SkeletonRows } from '@/components/motion/Skeleton'
import { cn } from '@/lib/utils'
import { format } from 'date-fns'
import { api, apiError } from '@/lib/api'
import { formatMoney, CurrencyOption } from '@/lib/money'
import { useCurrencies } from '@/lib/useCurrencies'
import { COUNTRIES, ZA_BANKS, guessCountry } from '@/lib/countries'
import { formatDateTime } from '@/lib/time'
import { withTeacherAuth } from '@/middleware/withAuth'

type Totals = { held: string; available: string; in_payout: string; paid_out: string }

interface WalletData {
  // totals are in `currency`, the teacher's current pricing currency
  currency: string
  totals: Totals
  // Earnings in currencies the teacher priced in before
  otherCurrencies?: Array<Totals & { currency: string }>
  earnings: Array<{
    id: number
    class_id: number
    currency: string
    gross_amount: string
    commission_amount: string
    net_amount: string
    status: 'held' | 'available' | 'paid_out' | 'reversed'
    payout_id: number | null
    subject: string
    start_time: string
    student_name: string
  }>
  payouts: Array<{
    id: number
    amount: string
    currency: string
    method: 'eft' | 'stripe'
    status: 'pending' | 'processing' | 'paid' | 'failed' | 'cancelled'
    reference: string | null
    processed_at: string | null
    created_at: string
  }>
  payoutMethod: 'eft' | 'stripe'
  hasBankDetails: boolean
}

interface PayoutDetails {
  bankName: string | null
  accountHolder: string | null
  accountNumberMasked: string | null
  bankCountry: string | null
  branchCode: string | null
  swift: string | null
  accountType: string | null
  stripeConnected: boolean
  stripePayoutsEnabled: boolean
}

const earningBadge = (status: string, inPayout: boolean) => {
  if (status === 'held') return <Badge variant="outline">Awaiting lesson</Badge>
  if (status === 'available' && inPayout) return <Badge variant="gold">On its way</Badge>
  if (status === 'available') return <Badge>Available</Badge>
  if (status === 'paid_out') return <Badge variant="success">Paid</Badge>
  return <Badge variant="secondary">Refunded</Badge>
}

const payoutBadge = (status: string) => {
  switch (status) {
    case 'paid': return <Badge variant="success">Paid</Badge>
    case 'pending':
    case 'processing': return <Badge variant="warning">Processing</Badge>
    default: return <Badge variant="destructive" className="capitalize">{status}</Badge>
  }
}

function TeacherPayouts() {
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const [wallet, setWallet] = useState<WalletData | null>(null)
  const [details, setDetails] = useState<PayoutDetails | null>(null)
  const [loading, setLoading] = useState(true)
  const [savingBank, setSavingBank] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const [connectingStripe, setConnectingStripe] = useState(false)
  const [stripeUnavailable, setStripeUnavailable] = useState(false)
  const [bank, setBank] = useState({ bankCountry: '', bankName: '', accountHolder: '', accountNumber: '', branchCode: '', swift: '', accountType: '' })
  const [teaching, setTeaching] = useState({ lessonPrice: '', currency: 'USD', lessonDurationMinutes: '60', bio: '', subjects: '' })
  const [savedCurrency, setSavedCurrency] = useState('USD')
  const currencies = useCurrencies()
  const countries = COUNTRIES()

  const load = useCallback(async () => {
    try {
      const [w, d, profile] = await Promise.all([
        api.get<WalletData>('/api/teachers/wallet'),
        api.get<PayoutDetails>('/api/teachers/payout-details'),
        api.get('/api/teachers/profile')
      ])
      setWallet(w)
      setDetails(d)
      setSavedCurrency((profile.profile || profile.teacher || profile).currency || w.currency || 'USD')
      setBank(prev => ({
        ...prev,
        bankCountry: d.bankCountry || guessCountry() || '',
        bankName: d.bankName || '',
        accountHolder: d.accountHolder || '',
        branchCode: d.branchCode || '',
        swift: d.swift || '',
        accountType: d.accountType || ''
      }))
      const t = profile.profile || profile.teacher || profile
      setTeaching({
        lessonPrice: t.lesson_price ? String(Number(t.lesson_price)) : '',
        currency: t.currency || w.currency || 'USD',
        lessonDurationMinutes: String(t.lesson_duration_minutes || 60),
        bio: t.bio || '',
        subjects: (t.subjects || []).join(', ')
      })
    } catch (error) {
      toast({ title: 'Couldn’t load payouts', description: apiError(error, 'Please refresh the page.'), variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (searchParams.get('stripe') === 'return') {
      toast({ title: 'Stripe', description: 'Thanks! Stripe will confirm your account shortly.' })
    }
  }, [searchParams, toast])

  const saveBank = async () => {
    setSavingBank(true)
    try {
      const isZA = bank.bankCountry === 'ZA'
      await api.put('/api/teachers/payout-details', {
        bankCountry: bank.bankCountry,
        bankName: bank.bankName,
        accountHolder: bank.accountHolder,
        accountNumber: bank.accountNumber,
        branchCode: bank.branchCode || null,
        swift: bank.swift || null,
        accountType: bank.accountType || (isZA ? 'cheque' : null)
      })
      toast({ title: 'Bank details saved', description: 'Future bank-transfer payouts will go to this account.' })
      setBank(prev => ({ ...prev, accountNumber: '' }))
      await load()
    } catch (error) {
      toast({ title: 'Could not save', description: apiError(error), variant: 'destructive' })
    } finally {
      setSavingBank(false)
    }
  }

  const saveTeaching = async () => {
    setSavingProfile(true)
    try {
      const subjects = teaching.subjects.split(',').map(s => s.trim()).filter(Boolean)
      await api.put('/api/teachers/teaching-profile', {
        ...(teaching.lessonPrice ? { lessonPrice: Number(teaching.lessonPrice) } : {}),
        currency: teaching.currency,
        lessonDurationMinutes: Number(teaching.lessonDurationMinutes),
        bio: teaching.bio,
        subjects
      })
      setSavedCurrency(teaching.currency)
      toast({ title: 'Teaching profile saved', description: 'Parents will see your updated price and subjects.' })
      await load()
    } catch (error) {
      toast({ title: 'Could not save', description: apiError(error), variant: 'destructive' })
    } finally {
      setSavingProfile(false)
    }
  }

  const connectStripe = async () => {
    setConnectingStripe(true)
    try {
      const { url } = await api.post<{ url: string }>('/api/teachers/stripe/connect')
      window.location.href = url
    } catch (error: any) {
      if (error?.response?.status === 400) setStripeUnavailable(true)
      toast({ title: 'Stripe', description: apiError(error, 'Could not start Stripe onboarding'), variant: 'destructive' })
      setConnectingStripe(false)
    }
  }

  if (loading) {
    return (
      <div className="page">
        <div className="skeleton mb-3 h-10 w-56 rounded-lg" />
        <div className="skeleton mb-8 h-5 w-96 max-w-full rounded-md" />
        <div className="skeleton mb-8 h-44 rounded-2xl" />
        <SkeletonRows rows={4} />
      </div>
    )
  }

  const totals = wallet?.totals
  const currency = wallet?.currency || savedCurrency
  const fm = (v?: string | number) => formatMoney(v, currency)
  const isZA = bank.bankCountry === 'ZA'
  const n = (v?: string) => Number(v || 0)
  const segments = [
    { key: 'held', label: 'Awaiting lesson', value: totals?.held, hint: 'Booked and paid; released when you complete the lesson', dot: 'bg-foreground/20' },
    { key: 'available', label: 'Available', value: totals?.available, hint: 'Goes out in the next payout run', dot: 'bg-primary' },
    { key: 'in_payout', label: 'On its way', value: totals?.in_payout, hint: 'Being transferred to you now', dot: 'bg-gold' },
    { key: 'paid_out', label: 'Paid out', value: totals?.paid_out, hint: 'Received in total', dot: 'bg-success/50' },
  ]
  const pipeline = segments.slice(0, 3)
  const pipelineTotal = pipeline.reduce((sum, seg) => sum + n(seg.value), 0)

  const th = 'px-5 py-3 font-medium'
  const td = 'px-5 py-3.5'

  return (
    <div className="page space-y-10">
      <div>
        <h1 className="page-title">Payouts</h1>
        <p className="page-subtitle max-w-2xl">
          Parents pay TaalimX when they book. When you mark a lesson complete, your share after the platform fee
          becomes available and is paid out to you.
        </p>
      </div>

      {!wallet?.hasBankDetails && wallet?.payoutMethod === 'eft' && (
        <div className="flex items-start gap-3 rounded-2xl border border-warning/20 bg-warning-soft p-4 text-[15px]">
          <Landmark className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <p className="text-foreground/80">
            Add your bank details under <span className="font-medium text-foreground">How I get paid</span> so we can
            pay you. Payouts are skipped until they&apos;re on file.
          </p>
        </div>
      )}

      {/* Balance */}
      <section className="rounded-2xl border bg-card p-6 shadow-card md:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Available for your next payout</p>
            <p className="num mt-2 font-display text-5xl font-medium tracking-display">{fm(totals?.available)}</p>
          </div>
          <div className="text-sm md:text-right">
            <p className="text-muted-foreground">Paid out to date</p>
            <p className="num mt-1 text-lg font-medium">{fm(totals?.paid_out)}</p>
          </div>
        </div>

        <div className="mt-8 flex h-2 overflow-hidden rounded-full bg-secondary" aria-hidden>
          {pipelineTotal > 0 && pipeline.map(seg => (
            <div key={seg.key} className={cn('h-full', seg.dot)} style={{ width: `${(n(seg.value) / pipelineTotal) * 100}%` }} />
          ))}
        </div>
        <dl className="mt-5 grid gap-5 sm:grid-cols-3">
          {pipeline.map(seg => (
            <div key={seg.key}>
              <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                <span className={cn('h-2 w-2 rounded-full', seg.dot)} /> {seg.label}
              </dt>
              <dd className="num mt-1 text-xl font-medium">{fm(seg.value)}</dd>
              <p className="mt-0.5 text-xs text-muted-foreground">{seg.hint}</p>
            </div>
          ))}
        </dl>

        {!!wallet?.otherCurrencies?.length && (
          <div className="mt-6 border-t pt-5">
            <p className="text-sm font-medium">Earnings in other currencies</p>
            <p className="mt-0.5 text-xs text-muted-foreground">From lessons booked before you changed currency. Each currency is paid out separately.</p>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {wallet.otherCurrencies.map(o => (
                <li key={o.currency} className="num rounded-xl bg-secondary/60 px-4 py-3 text-sm">
                  <span className="font-semibold">{o.currency}</span>
                  <span className="text-muted-foreground">
                    {' · '}{formatMoney(o.available, o.currency)} available
                    {Number(o.held) > 0 && <> · {formatMoney(o.held, o.currency)} awaiting lesson</>}
                    {Number(o.in_payout) > 0 && <> · {formatMoney(o.in_payout, o.currency)} on its way</>}
                    {' · '}{formatMoney(o.paid_out, o.currency)} paid out
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <Tabs defaultValue={searchParams.get('tab') === 'teaching' ? 'teaching' : 'earnings'}>
        <div className="-mx-5 overflow-x-auto px-5 pb-1 md:mx-0 md:px-0">
          <TabsList>
            <TabsTrigger value="earnings">Earnings</TabsTrigger>
            <TabsTrigger value="payouts">Payout history</TabsTrigger>
            <TabsTrigger value="bank">How I get paid</TabsTrigger>
            <TabsTrigger value="teaching">Price, length &amp; profile</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="earnings" className="mt-5">
          {wallet?.earnings.length ? (
            <div className="overflow-x-auto rounded-2xl border bg-card shadow-card">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="border-b text-left text-xs text-muted-foreground">
                  <tr>
                    <th className={th}>Lesson</th>
                    <th className={th}>Student</th>
                    <th className={cn(th, 'text-right')}>Price</th>
                    <th className={cn(th, 'text-right')}>Platform fee</th>
                    <th className={cn(th, 'text-right')}>You earn</th>
                    <th className={th}>Status</th>
                  </tr>
                </thead>
                <tbody className="num divide-y">
                  {wallet.earnings.map(e => (
                    <tr key={e.id} className="transition-colors hover:bg-secondary/50">
                      <td className={td}>
                        <div className="font-medium">{e.subject}</div>
                        <div className="text-xs text-muted-foreground">{formatDateTime(e.start_time)}</div>
                      </td>
                      <td className={td}>{e.student_name}</td>
                      <td className={cn(td, 'text-right')}>{formatMoney(e.gross_amount, e.currency)}</td>
                      <td className={cn(td, 'text-right text-muted-foreground')}>−{formatMoney(e.commission_amount, e.currency)}</td>
                      <td className={cn(td, 'text-right font-semibold')}>{formatMoney(e.net_amount, e.currency)}</td>
                      <td className={td}>{earningBadge(e.status, !!e.payout_id)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={<Wallet className="h-5 w-5" />} title="No earnings yet" body="They appear here once parents pay for your lessons." />
          )}
        </TabsContent>

        <TabsContent value="payouts" className="mt-5">
          {wallet?.payouts.length ? (
            <div className="overflow-x-auto rounded-2xl border bg-card shadow-card">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="border-b text-left text-xs text-muted-foreground">
                  <tr>
                    <th className={th}>Date</th>
                    <th className={th}>Method</th>
                    <th className={th}>Reference</th>
                    <th className={cn(th, 'text-right')}>Amount</th>
                    <th className={th}>Status</th>
                  </tr>
                </thead>
                <tbody className="num divide-y">
                  {wallet.payouts.map(p => (
                    <tr key={p.id} className="transition-colors hover:bg-secondary/50">
                      <td className={td}>{format(new Date(p.processed_at || p.created_at), 'd MMM yyyy')}</td>
                      <td className={td}>{p.method === 'stripe' ? 'Stripe' : 'Bank transfer'}</td>
                      <td className={cn(td, 'font-mono text-xs text-muted-foreground')}>{p.reference || '—'}</td>
                      <td className={cn(td, 'text-right font-semibold')}>{formatMoney(p.amount, p.currency)}</td>
                      <td className={td}>{payoutBadge(p.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={<Banknote className="h-5 w-5" />} title="No payouts yet" body="Your first payout appears here after your first completed lesson." />
          )}
        </TabsContent>

        <TabsContent value="bank" className="mt-5">
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border bg-card p-6 shadow-card">
              <div className="flex items-center gap-2.5">
                <Landmark className="h-5 w-5 text-muted-foreground" />
                <h2 className="text-xl font-medium">Bank account</h2>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {details?.accountNumberMasked
                  ? <>Current account: <span className="num font-medium text-foreground">{details.bankName} {details.accountNumberMasked}</span></>
                  : 'We pay available earnings to this account by bank transfer, in your lesson currency.'}
              </p>
              <div className="mt-6 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="bankCountry">Country of the bank</Label>
                  <Select value={bank.bankCountry || undefined} onValueChange={v => setBank({ ...bank, bankCountry: v })}>
                    <SelectTrigger id="bankCountry"><SelectValue placeholder="Select a country" /></SelectTrigger>
                    <SelectContent>
                      {countries.map(c => <SelectItem key={c.code} value={c.code}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bankName">Bank name</Label>
                  <Input id="bankName" list={isZA ? 'za-banks' : undefined} value={bank.bankName}
                    onChange={e => setBank({ ...bank, bankName: e.target.value })} />
                  {isZA && <datalist id="za-banks">{ZA_BANKS.map(b => <option key={b} value={b} />)}</datalist>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="holder">Account holder</Label>
                  <Input id="holder" value={bank.accountHolder} onChange={e => setBank({ ...bank, accountHolder: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="acc">{isZA ? 'Account number' : 'IBAN or account number'}</Label>
                  <Input id="acc" className="num uppercase" autoComplete="off" placeholder={details?.accountNumberMasked || (isZA ? '' : 'e.g. GB33 BUKB 2020 1555 5555 55')}
                    value={bank.accountNumber} onChange={e => setBank({ ...bank, accountNumber: e.target.value.replace(/[^A-Za-z0-9 ]/g, '').toUpperCase() })} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  {isZA ? (
                    <div className="space-y-1.5">
                      <Label htmlFor="branch">Branch code</Label>
                      <Input id="branch" inputMode="numeric" className="num" value={bank.branchCode}
                        onChange={e => setBank({ ...bank, branchCode: e.target.value.replace(/\D/g, '') })} />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="swift">SWIFT / BIC</Label>
                      <Input id="swift" className="num uppercase" maxLength={11} placeholder="e.g. CIBEEGCX" value={bank.swift}
                        onChange={e => setBank({ ...bank, swift: e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })} />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="accountType">Account type{isZA ? '' : ' (optional)'}</Label>
                    <Select value={bank.accountType || undefined} onValueChange={v => setBank({ ...bank, accountType: v })}>
                      <SelectTrigger id="accountType"><SelectValue placeholder="Choose" /></SelectTrigger>
                      <SelectContent>
                        {isZA ? (
                          <>
                            <SelectItem value="cheque">Cheque / current</SelectItem>
                            <SelectItem value="savings">Savings</SelectItem>
                            <SelectItem value="transmission">Transmission</SelectItem>
                          </>
                        ) : (
                          <>
                            <SelectItem value="current">Current / checking</SelectItem>
                            <SelectItem value="savings">Savings</SelectItem>
                          </>
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {isZA && (
                  <div className="space-y-1.5">
                    <Label htmlFor="swiftZa">SWIFT / BIC (optional)</Label>
                    <Input id="swiftZa" className="num uppercase" maxLength={11} value={bank.swift}
                      onChange={e => setBank({ ...bank, swift: e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase() })} />
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button onClick={saveBank} disabled={savingBank || !bank.accountNumber || !bank.bankCountry || !bank.bankName || (isZA && !bank.branchCode)}>
                    {savingBank && <Loader2 className="animate-spin" />}
                    Save bank details
                  </Button>
                  {details?.accountNumberMasked && !bank.accountNumber && (
                    <p className="text-xs text-muted-foreground">Re-enter the full account number to change your details.</p>
                  )}
                </div>
              </div>
            </section>

            <section className="flex flex-col rounded-2xl border bg-card p-6 shadow-card">
              <div className="flex items-center gap-2.5">
                <Zap className="h-5 w-5 text-muted-foreground" />
                <h2 className="text-xl font-medium">Automatic payouts with Stripe</h2>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Connect a Stripe account to be paid automatically as soon as you complete a card-paid lesson.
              </p>
              <div className="mt-6">
                {details?.stripePayoutsEnabled ? (
                  <div className="flex items-center gap-2.5 rounded-xl bg-success-soft px-4 py-3 text-sm font-medium text-success">
                    <CheckCircle className="h-4 w-4" /> Stripe is connected and ready for payouts.
                  </div>
                ) : stripeUnavailable ? (
                  <p className="rounded-xl bg-secondary px-4 py-3 text-sm text-muted-foreground">
                    Stripe payouts aren&apos;t available yet. You&apos;ll be paid by bank transfer.
                  </p>
                ) : (
                  <Button variant="outline" onClick={connectStripe} disabled={connectingStripe}>
                    {connectingStripe ? <Loader2 className="animate-spin" /> : <Banknote />}
                    {details?.stripeConnected ? 'Finish Stripe setup' : 'Connect Stripe'}
                  </Button>
                )}
              </div>
            </section>
          </div>
        </TabsContent>

        <TabsContent value="teaching" className="mt-5">
          <section className="max-w-2xl rounded-2xl border bg-card p-6 shadow-card">
            <h2 className="text-xl font-medium">Price &amp; teaching profile</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              This is what parents pay per lesson. The TaalimX platform fee is taken when the lesson is paid out.
            </p>
            <div className="mt-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-[1fr_1fr_1fr]">
                <div className="space-y-1.5">
                  <Label htmlFor="price">Price per lesson</Label>
                  <Input id="price" type="number" min="1" step="1" className="num" value={teaching.lessonPrice}
                    onChange={e => setTeaching({ ...teaching, lessonPrice: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="currency">Currency</Label>
                  <Select value={teaching.currency} onValueChange={v => setTeaching({ ...teaching, currency: v })}>
                    <SelectTrigger id="currency"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {withCurrent(currencies, teaching.currency).map(c => <SelectItem key={c.code} value={c.code}>{c.code} · {c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Class length</Label>
                  <Select value={teaching.lessonDurationMinutes} onValueChange={v => setTeaching({ ...teaching, lessonDurationMinutes: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {['30', '45', '60', '90'].map(m => <SelectItem key={m} value={m}>{m} minutes</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {teaching.currency !== savedCurrency ? (
                <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-foreground/80">
                  Changing currency only affects new bookings. Lessons already booked stay in {savedCurrency}
                  {teaching.lessonPrice ? <>, and new lessons will cost <span className="num font-medium text-foreground">{formatMoney(teaching.lessonPrice, teaching.currency)}</span></> : ''}.
                </p>
              ) : teaching.lessonPrice ? (
                <p className="text-xs text-muted-foreground">
                  Parents see <span className="num font-medium text-foreground">{formatMoney(teaching.lessonPrice, teaching.currency)}</span> per lesson.
                  Changing currency only affects new bookings.
                </p>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="subjects">Subjects (comma separated)</Label>
                <Input id="subjects" placeholder="Quran Recitation, Tajweed, Arabic Language" value={teaching.subjects}
                  onChange={e => setTeaching({ ...teaching, subjects: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="bio">About you</Label>
                <Textarea id="bio" rows={5} maxLength={2000} value={teaching.bio}
                  placeholder="Where you studied, how long you've taught, and how you work with children."
                  onChange={e => setTeaching({ ...teaching, bio: e.target.value })} />
              </div>
              <Button onClick={saveTeaching} disabled={savingProfile}>
                {savingProfile && <Loader2 className="animate-spin" />}
                Save profile
              </Button>
            </div>
          </section>
        </TabsContent>
      </Tabs>
    </div>
  )
}

// Keeps the saved currency selectable even if it's no longer offered
function withCurrent(list: CurrencyOption[], code: string) {
  return list.some(c => c.code === code) ? list : [{ code, name: code, providers: [] }, ...list]
}

function EmptyState({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-dashed bg-card/50 px-6 py-14 text-center">
      <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-muted-foreground">{icon}</span>
      <p className="mt-3 font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
    </div>
  )
}

export default withTeacherAuth(TeacherPayouts)

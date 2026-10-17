'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import { Download } from 'lucide-react'
import { SkeletonRows } from '@/components/motion/Skeleton'
import { formatMoney, formatMoneyCompact } from '@/lib/money'
import { api } from '@/lib/api'
import { ymdLocal } from '@/lib/time'
import { earningsByMonth, WalletSummary } from '@/lib/earnings'
import { cn } from '@/lib/utils'
import axios from 'axios'
import { format } from 'date-fns'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts'

interface MonthlyEarning {
  month: string
  lesson_count: number
  total_earned: string
  paid_amount: string
  pending_amount: string
}

interface Payment {
  id: number
  amount: number
  currency: string
  payment_date: string | null
  created_at: string
  status: 'pending' | 'completed' | 'failed' | 'cancelled' | 'refunded'
  subject: string
  student_first_name: string
  student_last_name: string
  start_time: string
}

export default function TeacherEarnings() {
  const router = useRouter()
  const { toast } = useToast()
  const [monthlyEarnings, setMonthlyEarnings] = useState<MonthlyEarning[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [wallet, setWallet] = useState<WalletSummary | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    status: ''
  })

  useEffect(() => {
    fetchEarningsData()
  }, [])

  const fetchEarningsData = async () => {
    try {
      setIsLoading(true)
      const token = localStorage.getItem('token')
      
      if (!token) {
        router.push('/sign-in')
        return
      }

      // Fetch monthly earnings summary
      const earningsResponse = await axios.get(
        `${process.env.NEXT_PUBLIC_API_URL}/api/teachers/earnings`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )
      setMonthlyEarnings(earningsResponse.data)
      setWallet(await api.get<WalletSummary>('/api/teachers/wallet').catch(() => null))

      // Fetch payment history
      const params = new URLSearchParams()
      Object.entries(filters).forEach(([key, value]) => {
        if (value && value !== 'all') params.append(key, value)
      })

      const paymentsResponse = await axios.get(
        `${process.env.NEXT_PUBLIC_API_URL}/api/payments/history?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )
      // The API returns { payments, pagination }
      const history = paymentsResponse.data
      setPayments(Array.isArray(history) ? history : history?.payments || [])

      setIsLoading(false)
    } catch (error) {
      toast({
        title: 'Couldn’t load earnings',
        description: 'Check your connection and try again.',
        variant: 'destructive'
      })
      setIsLoading(false)
    }
  }

  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }))
  }

  const handleApplyFilters = () => {
    fetchEarningsData()
  }

  const currency = wallet?.currency || 'USD'
  const fm = (v: string | number) => formatMoney(v, currency)

  // Month ('YYYY-MM', in the teacher's own timezone) -> paid/pending, in the current currency only
  const months = earningsByMonth(wallet?.earnings || [], currency)
  const monthName = (ym: string, pattern: string) => format(new Date(`${ym}-01T12:00:00`), pattern)

  const downloadEarningsCsv = () => {
    // Create CSV content
    const headers = ['Month', 'Lessons', 'Currency', 'Total Earned', 'Paid Amount', 'Pending Amount']
    const rows = months.map(([ym, m]) => [
      monthName(ym, 'MMMM yyyy'),
      m.lessons,
      currency,
      (m.paid + m.pending).toFixed(2),
      m.paid.toFixed(2),
      m.pending.toFixed(2)
    ])
    
    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.join(','))
    ].join('\n')
    
    // Create download link
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.setAttribute('href', url)
    link.setAttribute('download', `teacher_earnings_${format(new Date(), 'yyyy-MM-dd')}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // Format data for chart
  const chartData = months.slice(0, 6).reverse().map(([ym, m]) => ({ // Show last 6 months
    name: monthName(ym, 'MMM yyyy'),
    Paid: m.paid,
    Pending: m.pending
  }))

  // Summary statistics (in the current currency)
  const t = wallet?.totals
  const totalEarned = t ? Number(t.held) + Number(t.available) + Number(t.in_payout) + Number(t.paid_out) : 0
  const totalPending = t ? Number(t.held) + Number(t.available) + Number(t.in_payout) : 0
  const lessonsInCurrency = months.reduce((sum, [, m]) => sum + m.lessons, 0)
  const totalLessons = monthlyEarnings.reduce((sum, earning) => sum + Number(earning.lesson_count), 0)
  const currentMonth = months.find(([ym]) => ym === ymdLocal().slice(0, 7))?.[1]

  const stats = [
    { label: 'Total earned', value: fm(totalEarned), note: `${totalLessons} lessons completed` },
    { label: 'This month', value: fm(currentMonth ? currentMonth.paid + currentMonth.pending : 0), note: `${currentMonth?.lessons || 0} lessons` },
    { label: 'Waiting to be paid out', value: fm(totalPending), note: 'Paid out in the next run' },
    { label: 'Average per lesson', value: fm(lessonsInCurrency > 0 ? totalEarned / lessonsInCurrency : 0), note: 'After platform fee' },
  ]

  const paymentBadge = (status: Payment['status']) =>
    status === 'completed' ? <Badge variant="success">Paid</Badge>
      : status === 'pending' ? <Badge variant="warning">Pending</Badge>
      : status === 'cancelled' || status === 'refunded' ? <Badge variant="secondary" className="capitalize">{status}</Badge>
      : <Badge variant="destructive">Failed</Badge>

  return (
    <div className="page">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="page-title">Earnings</h1>
          <p className="page-subtitle">What you&rsquo;ve earned from completed lessons, month by month.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={downloadEarningsCsv} disabled={months.length === 0}>
            <Download /> Export CSV
          </Button>
          <Button asChild>
            <Link href="/teacher/payouts">Payouts</Link>
          </Button>
        </div>
      </div>

      <dl className="mt-8 grid overflow-hidden rounded-2xl border bg-card shadow-card sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat, i) => (
          <div key={stat.label} className={cn('p-6', i > 0 && 'border-t sm:border-t-0', i % 2 === 1 && 'sm:border-l', i >= 2 && 'sm:border-t lg:border-t-0', i > 0 && 'lg:border-l')}>
            <dt className="text-sm text-muted-foreground">{stat.label}</dt>
            <dd className="num mt-2 font-display text-3xl font-medium tracking-display">{stat.value}</dd>
            <p className="num mt-1 text-xs text-muted-foreground">{stat.note}</p>
          </div>
        ))}
      </dl>
      {!!wallet?.otherCurrencies?.length && (
        <p className="mt-3 text-xs text-muted-foreground">
          Shown in {currency}. You also have earnings in {wallet.otherCurrencies.map(o => o.currency).join(', ')}; see{' '}
          <Link href="/teacher/payouts" className="font-medium text-foreground underline underline-offset-4">Payouts</Link>.
        </p>
      )}

      {/* Chart */}
      <section className="mt-8 rounded-2xl border bg-card p-6 shadow-card">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-xl font-medium">Last six months</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Paid out and still pending, per month, in {currency}</p>
          </div>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" /> Paid out</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-gold" /> Pending</span>
          </div>
        </div>
        {chartData.length === 0 ? (
          <p className="mt-6 rounded-xl border border-dashed py-14 text-center text-sm text-muted-foreground">
            Your chart fills in after your first completed lesson.
          </p>
        ) : (
          <div className="mt-6 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 4, right: 4, left: -8, bottom: 0 }} barCategoryGap="30%" maxBarSize={56}>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                <YAxis tickLine={false} axisLine={false} width={56} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
                  tickFormatter={(v) => formatMoneyCompact(Number(v), currency)} />
                <Tooltip
                  cursor={{ fill: 'hsl(var(--secondary))' }}
                  contentStyle={{ borderRadius: 12, border: '1px solid hsl(var(--border))', boxShadow: '0 12px 32px -12px rgba(0,0,0,.18)', fontSize: 13 }}
                  formatter={(value, name) => [fm(Number(value)), name === 'Paid' ? 'Paid out' : 'Pending']}
                />
                <Bar dataKey="Paid" fill="hsl(var(--primary))" stackId="a" />
                <Bar dataKey="Pending" fill="hsl(var(--gold))" stackId="a" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Payment history */}
      <section className="mt-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-2xl font-medium">Lesson payments</h2>
            <p className="mt-1 text-sm text-muted-foreground">Every payment for a lesson you taught.</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-full space-y-1.5 sm:w-40">
              <Label htmlFor="status" className="text-xs text-muted-foreground">Status</Label>
              <Select value={filters.status} onValueChange={(value) => handleFilterChange('status', value)}>
                <SelectTrigger id="status"><SelectValue placeholder="All statuses" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="completed">Paid</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex-1 space-y-1.5 sm:w-40 sm:flex-none">
              <Label htmlFor="startDate" className="text-xs text-muted-foreground">From</Label>
              <Input id="startDate" type="date" value={filters.startDate} onChange={(e) => handleFilterChange('startDate', e.target.value)} />
            </div>
            <div className="flex-1 space-y-1.5 sm:w-40 sm:flex-none">
              <Label htmlFor="endDate" className="text-xs text-muted-foreground">To</Label>
              <Input id="endDate" type="date" value={filters.endDate} onChange={(e) => handleFilterChange('endDate', e.target.value)} />
            </div>
            <Button variant="outline" className="h-11" onClick={handleApplyFilters}>Apply</Button>
          </div>
        </div>

        <div className="mt-5">
          {isLoading ? (
            <SkeletonRows rows={5} />
          ) : payments.length === 0 ? (
            <p className="rounded-2xl border border-dashed bg-card/50 py-14 text-center text-sm text-muted-foreground">
              No payments match these filters.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border bg-card shadow-card">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="px-5 py-3 font-medium">Paid on</th>
                    <th className="px-5 py-3 font-medium">Student</th>
                    <th className="px-5 py-3 font-medium">Subject</th>
                    <th className="px-5 py-3 font-medium">Lesson date</th>
                    <th className="px-5 py-3 text-right font-medium">Amount</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="num divide-y">
                  {payments.map((payment) => (
                    <tr key={payment.id} className="transition-colors hover:bg-secondary/50">
                      <td className="px-5 py-3.5 text-muted-foreground">{format(new Date(payment.payment_date || payment.created_at), 'd MMM yyyy')}</td>
                      <td className="px-5 py-3.5 font-medium">{payment.student_first_name} {payment.student_last_name}</td>
                      <td className="px-5 py-3.5">{payment.subject}</td>
                      <td className="px-5 py-3.5 text-muted-foreground">{format(new Date(payment.start_time), 'd MMM yyyy')}</td>
                      <td className="px-5 py-3.5 text-right font-medium">{formatMoney(payment.amount, payment.currency)}</td>
                      <td className="px-5 py-3.5">{paymentBadge(payment.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

'use client'

import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useToast } from '@/components/ui/use-toast'
import { ArrowRight } from 'lucide-react'
import { api, apiError } from '@/lib/api'
import { formatMoney, formatMoneyCompact } from '@/lib/money'
import { KpiRow, LoadingRow, Panel, StatTile } from './shared'
import { cn } from '@/lib/utils'

interface Overview {
  people: { teachers: number; pending_teachers: number; approved_teachers: number; parents: number; students: number }
  classes: { awaiting_payment: number; upcoming: number; awaiting_completion: number; completed: number; cancelled: number }
  money: {
    gross_volume: string
    platform_revenue: string
    gross_this_month: string
    revenue_this_month: string
    pending_payments: number
    commission_rate: number
  }
  ledger: { held: string; available: string; in_payout: string; paid_out: string }
  monthlyTrend: Array<{ month: string; gross: string; revenue: string; payments: number }>
  // Main currency (most volume); money/ledger/monthlyTrend describe it
  currency: string
  moneyByCurrency?: Array<Omit<Overview['money'], 'commission_rate'> & { currency: string }>
  ledgerByCurrency?: Array<Overview['ledger'] & { currency: string }>
  monthlyTrendByCurrency?: Array<Overview['monthlyTrend'][number] & { currency: string }>
  refundsDue: number
}

const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleString(undefined, { month: 'short' })
}

export default function OverviewTab({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { toast } = useToast()
  const [data, setData] = useState<Overview | null>(null)
  // Money is never added up across currencies: the admin looks at one currency at a time
  const [viewCurrency, setViewCurrency] = useState<string | null>(null)

  useEffect(() => {
    api.get<Overview>('/api/admin/overview')
      .then(setData)
      .catch(error => toast({ title: 'Error', description: apiError(error, 'Failed to load overview'), variant: 'destructive' }))
  }, [toast])

  // SVG fill attributes can't resolve CSS variables, so read the theme colour once
  const primary = useMemo(() => {
    if (typeof window === 'undefined') return '#14523f'
    const v = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()
    return v ? `hsl(${v.split(' ').join(', ')})` : '#14523f'
  }, [])
  const primaryFaint = primary.replace('hsl(', 'hsla(').replace(')', ', 0.22)')

  if (!data) return <LoadingRow />

  const currencies = Array.from(new Set([
    data.currency,
    ...(data.moneyByCurrency || []).map(r => r.currency),
    ...(data.ledgerByCurrency || []).map(r => r.currency)
  ].filter(Boolean)))
  const currency = viewCurrency && currencies.includes(viewCurrency) ? viewCurrency : data.currency
  const isMain = currency === data.currency
  const zeroMoney = { gross_volume: '0', platform_revenue: '0', gross_this_month: '0', revenue_this_month: '0', pending_payments: 0 }
  const zeroLedger = { held: '0', available: '0', in_payout: '0', paid_out: '0' }
  const money = isMain ? data.money
    : { ...zeroMoney, ...(data.moneyByCurrency || []).find(r => r.currency === currency), commission_rate: data.money.commission_rate }
  const ledger = isMain ? data.ledger : { ...zeroLedger, ...(data.ledgerByCurrency || []).find(r => r.currency === currency) }
  const trend = isMain ? data.monthlyTrend : (data.monthlyTrendByCurrency || []).filter(r => r.currency === currency)
  const fm = (v: string | number) => formatMoney(v, currency)

  const chartData = trend.map(row => ({
    month: monthLabel(row.month),
    'Gross volume': Number(row.gross),
    'Platform revenue': Number(row.revenue)
  }))

  const attention = [
    data.refundsDue > 0 && {
      tab: 'payments', tone: 'bg-destructive',
      text: <><strong className="font-semibold">{data.refundsDue}</strong> paid {data.refundsDue === 1 ? 'class was' : 'classes were'} cancelled and need a refund</>
    },
    data.people.pending_teachers > 0 && {
      tab: 'teachers', tone: 'bg-gold',
      text: <><strong className="font-semibold">{data.people.pending_teachers}</strong> teacher {data.people.pending_teachers === 1 ? 'application' : 'applications'} waiting for review</>
    },
    data.classes.awaiting_completion > 0 && {
      tab: 'classes', tone: 'bg-info',
      text: <><strong className="font-semibold">{data.classes.awaiting_completion}</strong> paid {data.classes.awaiting_completion === 1 ? 'class has' : 'classes have'} started but not been marked complete</>
    }
  ].filter(Boolean) as Array<{ tab: string; tone: string; text: React.ReactNode }>

  const pipeline = [
    { label: 'Awaiting payment', value: data.classes.awaiting_payment, tone: 'bg-warning' },
    { label: 'Paid, upcoming', value: data.classes.upcoming, tone: 'bg-info' },
    { label: 'Started, not completed', value: data.classes.awaiting_completion, tone: 'bg-gold' },
    { label: 'Completed', value: data.classes.completed, tone: 'bg-success' },
    { label: 'Cancelled', value: data.classes.cancelled, tone: 'bg-muted-foreground/40' }
  ]
  const pipelineTotal = pipeline.reduce((sum, row) => sum + row.value, 0)

  return (
    <div className="space-y-6">
      {attention.length > 0 && (
        <Panel title="Needs your attention">
          <ul className="divide-y">
            {attention.map(item => (
              <li key={item.tab}>
                <button
                  onClick={() => onNavigate(item.tab)}
                  className="group flex w-full items-center gap-3 px-5 py-3.5 text-left text-sm transition-colors hover:bg-secondary/40 sm:px-6"
                >
                  <span className={cn('h-2 w-2 shrink-0 rounded-full', item.tone)} />
                  <span className="flex-1">{item.text}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {currencies.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Currency</span>
          {currencies.map(code => (
            <button
              key={code}
              onClick={() => setViewCurrency(code)}
              aria-pressed={code === currency}
              className={cn(
                'num rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                code === currency ? 'border-foreground bg-foreground text-background' : 'bg-card hover:bg-secondary'
              )}
            >
              {code}
            </button>
          ))}
          <span className="text-xs text-muted-foreground">Totals are kept separately for each currency.</span>
        </div>
      )}

      <KpiRow>
        <StatTile label="Platform revenue · this month" value={fm(money.revenue_this_month)} tone="positive"
          hint={`${fm(money.platform_revenue)} all time · ${Math.round(money.commission_rate * 100)}% commission`} />
        <StatTile label="Gross volume · this month" value={fm(money.gross_this_month)}
          hint={`${fm(money.gross_volume)} all time`} />
        <StatTile label="Owed to teachers" value={fm(Number(ledger.available) + Number(ledger.in_payout))} tone="warning"
          hint={`${fm(ledger.available)} ready · ${fm(ledger.in_payout)} in payout`} />
        <StatTile label="Held for upcoming classes" value={fm(ledger.held)}
          hint={`${fm(ledger.paid_out)} paid out to date`} />
      </KpiRow>

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Last 6 months" description={`Completed payments and TaalimX’s share, in ${currency}`} flush={false}>
          <div className="h-72">
            {chartData.length === 0 ? (
              <p className="pt-24 text-center text-sm text-muted-foreground">No completed payments yet</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ left: -8, right: 8, top: 8 }} barGap={4}>
                  <CartesianGrid stroke="#e7e1d6" vertical={false} />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: '#6f675c', fontSize: 12 }} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: '#6f675c', fontSize: 12 }}
                    tickFormatter={(v: number) => formatMoneyCompact(v, currency)} />
                  <Tooltip
                    formatter={(v: number) => fm(v)}
                    cursor={{ fill: '#efe9df', opacity: 0.6 }}
                    contentStyle={{ borderRadius: 12, border: '1px solid #e7e1d6', boxShadow: '0 12px 32px -12px rgba(0,0,0,0.18)', fontSize: 13 }}
                  />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar dataKey="Gross volume" fill={primaryFaint} radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="Platform revenue" fill={primary} radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>

        <Panel title="Class pipeline" description="Where every booking currently sits" flush={false}>
          {pipelineTotal > 0 && (
            <div className="mb-5 flex h-2 overflow-hidden rounded-full bg-secondary">
              {pipeline.filter(r => r.value > 0).map(row => (
                <span key={row.label} className={cn('h-full', row.tone)} style={{ width: `${(row.value / pipelineTotal) * 100}%` }} />
              ))}
            </div>
          )}
          <ul className="space-y-3 text-sm">
            {pipeline.map(row => (
              <li key={row.label} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2.5 text-muted-foreground">
                  <span className={cn('h-2 w-2 rounded-full', row.tone)} />
                  {row.label}
                </span>
                <span className="num font-semibold">{row.value}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <KpiRow cols={3}>
        <StatTile label="Teachers" value={data.people.teachers}
          hint={`${data.people.approved_teachers} approved · ${data.people.pending_teachers} pending`} />
        <StatTile label="Parents" value={data.people.parents} />
        <StatTile label="Students" value={data.people.students} />
      </KpiRow>
    </div>
  )
}

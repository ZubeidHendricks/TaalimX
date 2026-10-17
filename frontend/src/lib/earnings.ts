import { ymdLocal } from '@/lib/time'

// A teacher's wallet (GET /api/teachers/wallet). Totals are in `currency`, the current pricing currency.
export interface WalletSummary {
  currency: string
  totals: { held: string; available: string; in_payout: string; paid_out: string }
  otherCurrencies?: Array<{ currency: string; held: string; available: string; in_payout: string; paid_out: string }>
  earnings: Array<{ currency: string; net_amount: string; status: string; start_time: string }>
  hasBankDetails?: boolean
  payoutMethod?: string
}

export type MonthTotals = { lessons: number; paid: number; pending: number }

// Newest-first [YYYY-MM, totals] per month (in the viewer's timezone), for one currency only
export function earningsByMonth(earnings: WalletSummary['earnings'], currency: string): [string, MonthTotals][] {
  const byMonth = new Map<string, MonthTotals>()
  for (const e of earnings) {
    if (e.currency !== currency || e.status === 'reversed') continue
    const key = ymdLocal(e.start_time).slice(0, 7)
    const row = byMonth.get(key) || { lessons: 0, paid: 0, pending: 0 }
    row.lessons += 1
    if (e.status === 'paid_out') row.paid += Number(e.net_amount)
    else row.pending += Number(e.net_amount)
    byMonth.set(key, row)
  }
  return Array.from(byMonth.entries()).sort(([a], [b]) => b.localeCompare(a))
}

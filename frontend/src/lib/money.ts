// Every amount travels with its own ISO 4217 currency; never sum across currencies.
const cache = new Map<string, Intl.NumberFormat>()

function formatter(currency: string, short: boolean) {
  const key = `${currency}|${short}`
  let f = cache.get(key)
  if (!f) {
    f = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      ...(short ? { minimumFractionDigits: 0, maximumFractionDigits: 2 } : {})
    })
    cache.set(key, f)
  }
  return f
}

type Amount = number | string | null | undefined

function format(value: Amount, currency: string | null | undefined, short: boolean) {
  const n = Number(value || 0)
  const code = (currency || 'USD').trim().toUpperCase()
  try {
    // Short form drops '.00' but keeps real cents
    const f = formatter(code, short && Number.isInteger(n))
    return f.format(n)
  } catch {
    return `${code} ${n.toFixed(short && Number.isInteger(n) ? 0 : 2)}`
  }
}

// '$25.00', 'R 150.00', 'E£1,200.00'
export const formatMoney = (value: Amount, currency: string | null | undefined) => format(value, currency, false)

// '$25', 'R 150', '$25.50' — for prices on cards
export const formatMoneyShort = (value: Amount, currency: string | null | undefined) => format(value, currency, true)

// Just the symbol, e.g. for chart axes: '$', 'R', 'E£'
export function currencySymbol(currency: string | null | undefined) {
  try {
    return formatter((currency || 'USD').toUpperCase(), true).formatToParts(0).find(p => p.type === 'currency')?.value || currency || ''
  } catch {
    return currency || ''
  }
}

// Compact axis ticks: '$1.2k'
export function formatMoneyCompact(value: number, currency: string | null | undefined) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency', currency: (currency || 'USD').toUpperCase(), currencyDisplay: 'narrowSymbol',
      notation: 'compact', maximumFractionDigits: 1
    }).format(value)
  } catch {
    return String(value)
  }
}

export type CurrencyOption = { code: string; name: string; providers: string[] }

// Money summed per currency, e.g. { USD: 50, ZAR: 300 }
export function sumByCurrency<T>(items: T[], amount: (item: T) => Amount, currency: (item: T) => string | null | undefined) {
  const totals: Record<string, number> = {}
  for (const item of items) {
    const code = (currency(item) || 'USD').toUpperCase()
    totals[code] = (totals[code] || 0) + Number(amount(item) || 0)
  }
  return totals
}

// '$50.00 + R 300.00'
export const formatTotals = (totals: Record<string, number>, fallbackCurrency = 'USD') => {
  const entries = Object.entries(totals)
  if (!entries.length) return formatMoney(0, fallbackCurrency)
  return entries.map(([code, n]) => formatMoney(n, code)).join(' + ')
}

// Which payment providers can take each currency (mirrors backend services/money.js)
const PAYPAL_CURRENCIES = ['USD', 'GBP', 'EUR', 'AUD', 'CAD', 'NZD', 'SGD', 'MYR']

export function providersFor(currency: string | null | undefined): string[] {
  const code = (currency || '').toUpperCase()
  return ['stripe', ...(PAYPAL_CURRENCIES.includes(code) ? ['paypal'] : []), ...(code === 'ZAR' ? ['payfast'] : [])]
}

// A saved card can be charged in this currency (PayFast cards are rand-only)
export const canCardPay = (card: { provider: string }, currency: string | null | undefined) =>
  providersFor(currency).includes(card.provider)

// 'Card or PayPal', 'Card or PayFast', 'Card'
export function payNowMethods(currency: string | null | undefined) {
  const p = providersFor(currency)
  const extra = [p.includes('paypal') && 'PayPal', p.includes('payfast') && 'PayFast'].filter(Boolean)
  return ['Card', ...extra].join(extra.length > 1 ? ', ' : ' or ').replace(/, ([^,]+)$/, ' or $1')
}

'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { CurrencyOption } from '@/lib/money'

// Shown if the list can't be loaded; the server validates the choice anyway
const FALLBACK: CurrencyOption[] = [
  { code: 'USD', name: 'US dollar', providers: [] },
  { code: 'GBP', name: 'British pound', providers: [] },
  { code: 'EUR', name: 'Euro', providers: [] }
]

let cached: CurrencyOption[] | null = null

// Currencies a teacher can price lessons in (GET /api/search/currencies)
export function useCurrencies() {
  const [currencies, setCurrencies] = useState<CurrencyOption[]>(cached || [])
  useEffect(() => {
    if (cached) return
    api.get<CurrencyOption[]>('/api/search/currencies')
      .then(list => { cached = list; setCurrencies(list) })
      .catch(() => setCurrencies(FALLBACK))
  }, [])
  return currencies
}

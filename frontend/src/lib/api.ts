import axios, { AxiosRequestConfig } from 'axios'

export const API_URL = process.env.NEXT_PUBLIC_API_URL

export function authConfig(extra: AxiosRequestConfig = {}): AxiosRequestConfig {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null
  return {
    ...extra,
    headers: { ...(extra.headers || {}), Authorization: `Bearer ${token}` }
  }
}

export const api = {
  get: <T = any>(path: string, config?: AxiosRequestConfig) =>
    axios.get<T>(`${API_URL}${path}`, authConfig(config)).then(r => r.data),
  post: <T = any>(path: string, body: unknown = {}, config?: AxiosRequestConfig) =>
    axios.post<T>(`${API_URL}${path}`, body, authConfig(config)).then(r => r.data),
  put: <T = any>(path: string, body: unknown = {}, config?: AxiosRequestConfig) =>
    axios.put<T>(`${API_URL}${path}`, body, authConfig(config)).then(r => r.data),
  patch: <T = any>(path: string, body: unknown = {}, config?: AxiosRequestConfig) =>
    axios.patch<T>(`${API_URL}${path}`, body, authConfig(config)).then(r => r.data),
  delete: <T = any>(path: string, config?: AxiosRequestConfig) =>
    axios.delete<T>(`${API_URL}${path}`, authConfig(config)).then(r => r.data)
}

// Pulls the backend's { code } out of an axios error (e.g. OUTSTANDING_BALANCE).
export function apiErrorCode(error: any): string | undefined {
  return error?.response?.data?.code
}

export type SavedCard = {
  id: number
  provider: 'payfast' | 'stripe'
  brand: string | null
  last4: string | null
  expMonth: number | null
  expYear: number | null
  isDefault: boolean
  status: string
}

export const cardLabel = (card: Pick<SavedCard, 'brand' | 'last4'>) =>
  `${card.brand || 'Card'}${card.last4 ? ` \u2022\u2022\u2022\u2022 ${card.last4}` : ''}`

export type OutstandingItem = {
  payment_id: number
  amount: string
  currency: string
  class_id: number
  subject: string
  start_time: string
  teacher_name: string
  last_charge_error: string | null
  charge_attempts: number
}

// Classroom opens 15 minutes before the start and closes 30 minutes after the end.
export function classroomWindow(startTime: string, endTime: string) {
  const opensAt = new Date(new Date(startTime).getTime() - 15 * 60_000)
  const closesAt = new Date(new Date(endTime).getTime() + 30 * 60_000)
  const now = new Date()
  return { opensAt, closesAt, isOpen: now >= opensAt && now <= closesAt, isPast: now > closesAt }
}

// Pulls the backend's { error } message out of an axios error.
export function apiError(error: any, fallback = 'Something went wrong'): string {
  return error?.response?.data?.error || error?.message || fallback
}

// Opens a protected file (teacher documents) by fetching it with the auth header.
export async function openProtectedFile(storedUrl: string) {
  const filename = storedUrl.split('/').pop()
  const response = await axios.get(`${API_URL}/api/uploads/file/${filename}`, authConfig({ responseType: 'blob' }))
  const url = URL.createObjectURL(response.data)
  window.open(url, '_blank')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export async function downloadProtectedFile(path: string, filename: string) {
  const response = await axios.get(`${API_URL}${path}`, authConfig({ responseType: 'blob' }))
  const url = URL.createObjectURL(response.data)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export type CheckoutResponse = {
  paymentId: number
  amount: string
  currency: string
  provider: string
  checkout: {
    type: 'redirect' | 'form'
    url?: string
    action?: string
    fields?: Record<string, string>
  }
}

// Sends the browser to the payment provider (redirect, or auto-posted form for PayFast).
export function goToCheckout(checkout: CheckoutResponse['checkout']) {
  if (checkout.type === 'redirect' && checkout.url) {
    window.location.href = checkout.url
    return
  }
  if (checkout.type === 'form' && checkout.action && checkout.fields) {
    const form = document.createElement('form')
    form.method = 'POST'
    form.action = checkout.action
    Object.entries(checkout.fields).forEach(([name, value]) => {
      const input = document.createElement('input')
      input.type = 'hidden'
      input.name = name
      input.value = value
      form.appendChild(input)
    })
    document.body.appendChild(form)
    form.submit()
    return
  }
  throw new Error('Unsupported checkout response')
}

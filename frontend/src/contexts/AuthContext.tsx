'use client'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import axios from 'axios'
import { deviceTimezone } from '@/lib/time'

interface User {
  id: number
  email: string
  role: 'admin' | 'teacher' | 'parent'
  emailVerified?: boolean
  firstName?: string
  lastName?: string
  // IANA zone the API uses for this person's emails and WhatsApp messages
  timezone?: string
}

interface AuthContextType {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (data: RegisterData) => Promise<void>
  logout: () => void
  // Re-reads /api/auth/me (e.g. after verifying the email)
  refreshUser: () => Promise<void>
  // The API returns a fresh token on change; older sessions stop working
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>
  isAuthenticated: boolean
  emailVerified: boolean
  checkRole: (allowedRoles: string[]) => boolean
}

interface RegisterData {
  email: string
  password: string
  role: 'teacher' | 'parent'
  firstName: string
  lastName: string
  phoneNumber: string
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    // Check if user is logged in
    const token = localStorage.getItem('token')
    const userStr = localStorage.getItem('user')

    if (token && userStr) {
      try {
        const userData = JSON.parse(userStr)
        setUser(userData)
        
        // Set default axios header
        axios.defaults.headers.common['Authorization'] = `Bearer ${token}`
      } catch (error) {
        console.error('Error parsing user data:', error)
        localStorage.removeItem('token')
        localStorage.removeItem('user')
      }
    }
    
    setLoading(false)
  }, [])

  // Stores the token and user, and sets the default axios header
  const setSession = (token: string, userData: User) => {
    localStorage.setItem('token', token)
    localStorage.setItem('user', JSON.stringify(userData))
    axios.defaults.headers.common['Authorization'] = `Bearer ${token}`
    setUser(userData)
  }

  const clearSession = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    delete axios.defaults.headers.common['Authorization']
    setUser(null)
  }

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('token')
    if (!token) return
    try {
      const response = await axios.get(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      const me = response.data.user
      const profile = response.data.profile || {}
      const next: User = {
        id: me.id, email: me.email, role: me.role, emailVerified: Boolean(me.emailVerified),
        firstName: profile.first_name || undefined, lastName: profile.last_name || undefined,
        timezone: me.timezone || undefined
      }
      // Keep the API's copy of the timezone in step with this device (people travel)
      const tz = deviceTimezone()
      if (tz && tz !== 'UTC' && me.timezone !== tz) {
        axios.put(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/timezone`, { timezone: tz }, {
          headers: { Authorization: `Bearer ${token}` }
        }).then(() => {
          next.timezone = tz
          localStorage.setItem('user', JSON.stringify(next))
        }).catch(() => {
          // Not critical: notifications fall back to the last known zone
        })
      }
      localStorage.setItem('user', JSON.stringify(next))
      setUser(next)
    } catch (error: any) {
      // 401 = token expired or signed out by a password change/reset elsewhere
      if (error?.response?.status === 401) clearSession()
    }
  }, [])

  useEffect(() => {
    // Picks up verification done in another tab, and expired sessions
    if (localStorage.getItem('token')) refreshUser()
  }, [refreshUser])

  const login = async (email: string, password: string) => {
    try {
      const response = await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/login`, {
        email,
        password,
        timezone: deviceTimezone()
      })

      const { token, user: userData } = response.data
      setSession(token, userData)

      // Redirect based on role
      switch (userData.role) {
        case 'admin':
          router.push('/admin/dashboard')
          break
        case 'teacher':
          router.push('/teacher/dashboard')
          break
        case 'parent':
          router.push('/parent/dashboard')
          break
        default:
          router.push('/')
      }
    } catch (error) {
      console.error('Login error:', error)
      throw error
    }
  }

  const register = async (data: RegisterData) => {
    try {
      const response = await axios.post(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/register`, { ...data, timezone: deviceTimezone() })

      const { token, user: userData } = response.data
      setSession(token, userData)

      // Redirect based on role
      if (userData.role === 'teacher') {
        router.push('/teacher/onboarding')
      } else {
        router.push('/parent/onboarding')
      }
    } catch (error) {
      console.error('Registration error:', error)
      throw error
    }
  }

  const logout = () => {
    clearSession()
    router.push('/sign-in')
  }

  const changePassword = async (currentPassword: string, newPassword: string) => {
    const response = await axios.post(
      `${process.env.NEXT_PUBLIC_API_URL}/api/auth/change-password`,
      { currentPassword, newPassword },
      { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
    )
    if (response.data.token && user) setSession(response.data.token, user)
  }

  const checkRole = (allowedRoles: string[]) => {
    if (!user) return false
    return allowedRoles.includes(user.role)
  }

  const value = {
    user,
    loading,
    login,
    register,
    logout,
    refreshUser,
    changePassword,
    isAuthenticated: !!user,
    // Older stored sessions have no flag: don't nag until /me says otherwise
    emailVerified: user?.emailVerified !== false,
    checkRole
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

// HOC for protecting routes
export function withAuth<P extends object>(
  Component: React.ComponentType<P>,
  allowedRoles?: string[]
) {
  return function WithAuthComponent(props: P) {
    const { user, loading, isAuthenticated, checkRole } = useAuth()
    const router = useRouter()

    useEffect(() => {
      if (!loading) {
        if (!isAuthenticated) {
          router.push('/sign-in')
        } else if (allowedRoles && !checkRole(allowedRoles)) {
          // Redirect to appropriate dashboard based on role
          switch (user?.role) {
            case 'admin':
              router.push('/admin/dashboard')
              break
            case 'teacher':
              router.push('/teacher/dashboard')
              break
            case 'parent':
              router.push('/parent/dashboard')
              break
            default:
              router.push('/')
          }
        }
      }
    }, [loading, isAuthenticated, user, router])

    if (loading) {
      return (
        <div className="flex items-center justify-center min-h-screen">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      )
    }

    if (!isAuthenticated || (allowedRoles && !checkRole(allowedRoles))) {
      return null
    }

    return <Component {...props} />
  }
}

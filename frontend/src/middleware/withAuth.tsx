'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

interface WithAuthProps {
  allowedRoles?: string[]
}

export function withAuth<P extends object>(
  WrappedComponent: React.ComponentType<P>,
  { allowedRoles = [] }: WithAuthProps = {}
) {
  return function WithAuthComponent(props: P) {
    const router = useRouter()
    // The server can't see localStorage, so render nothing until mounted (avoids a hydration mismatch)
    const [mounted, setMounted] = useState(false)
    useEffect(() => setMounted(true), [])

    useEffect(() => {
      const checkAuth = () => {
        const token = localStorage.getItem('token')
        const userStr = localStorage.getItem('user')

        if (!token || !userStr) {
          router.push('/sign-in')
          return
        }

        try {
          const user = JSON.parse(userStr)
          
          // Check if user has the required role
          if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
            // Redirect to appropriate dashboard based on role
            switch (user.role) {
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
                router.push('/sign-in')
            }
            return
          }
        } catch (error) {
          console.error('Error parsing user data:', error)
          router.push('/sign-in')
        }
      }

      checkAuth()
    }, [router, allowedRoles])

    // Render nothing while checking authentication
    if (!mounted) return null
    const token = localStorage.getItem('token')
    if (!token) {
      return null
    }

    return <WrappedComponent {...props} />
  }
}

// Higher-order component for role-based protection
export const withRole = (allowedRoles: string[]) => {
  return function<P extends object>(Component: React.ComponentType<P>) {
    return withAuth(Component, { allowedRoles })
  }
}

// Convenience HOCs for specific roles
export const withAdminAuth = withRole(['admin'])
export const withTeacherAuth = withRole(['teacher'])
export const withParentAuth = withRole(['parent'])
export const withTeacherOrParentAuth = withRole(['teacher', 'parent'])

'use client'

import { MotionConfig } from 'framer-motion'

// reducedMotion="user": framer-motion skips transform/layout animation when the OS asks for less motion
export function Providers({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>
}

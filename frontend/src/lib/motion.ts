'use client'

import { useEffect, useState } from 'react'
import type { Transition } from 'framer-motion'

// Shared curves: springs for things that move, ease-out for things that appear. Never linear.
export const spring: Transition = { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }
export const softSpring: Transition = { type: 'spring', stiffness: 260, damping: 26 }
export const easeOut: Transition = { duration: 0.24, ease: [0.16, 1, 0.3, 1] }

// For list items entering/leaving with AnimatePresence + layout
export const listItem = {
  initial: { opacity: 0, y: 8, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, scale: 0.96, transition: { duration: 0.16 } }
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq) return
    setReduced(mq.matches)
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])
  return reduced
}

// A small, celebratory confetti burst (skipped for reduced motion)
export async function celebrate() {
  if (prefersReducedMotion()) return
  const confetti = (await import('canvas-confetti')).default
  // Brand ink green, saffron gold, soft green
  const colors = ['#026448', '#db9824', '#cfe9df', '#0b8a63', '#ffffff']
  confetti({ particleCount: 70, spread: 70, startVelocity: 38, origin: { y: 0.35 }, colors, scalar: 0.9, ticks: 160 })
  setTimeout(() => {
    confetti({ particleCount: 30, angle: 60, spread: 55, origin: { x: 0, y: 0.5 }, colors, scalar: 0.8 })
    confetti({ particleCount: 30, angle: 120, spread: 55, origin: { x: 1, y: 0.5 }, colors, scalar: 0.8 })
  }, 180)
}

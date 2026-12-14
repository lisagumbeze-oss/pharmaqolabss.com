'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

export default function MotionProvider() {
  const pathname = usePathname()

  useEffect(() => {
    const targets = Array.from(
      document.querySelectorAll<HTMLElement>('[data-animate], [data-stagger]'),
    )
    if (targets.length === 0) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion || typeof IntersectionObserver === 'undefined') {
      for (const el of targets) {
        el.setAttribute('data-revealed', 'true')
      }
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.setAttribute('data-revealed', 'true')
            observer.unobserve(entry.target)
          }
        }
      },
      {
        threshold: 0.12,
        rootMargin: '0px 0px -40px 0px',
      },
    )

    for (const el of targets) {
      if (el.getAttribute('data-revealed') !== 'true') {
        observer.observe(el)
      }
    }

    return () => observer.disconnect()
  }, [pathname])

  return null
}

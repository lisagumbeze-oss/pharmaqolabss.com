'use client'

import { useEffect, useState } from 'react'

interface PromoCountdownProps {
  endAt: string
  className?: string
}

interface TimeLeft {
  days: number
  hours: number
  minutes: number
  ended: boolean
}

function computeTimeLeft(endMs: number): TimeLeft {
  const diff = endMs - Date.now()
  if (diff <= 0 || !Number.isFinite(diff)) {
    return { days: 0, hours: 0, minutes: 0, ended: true }
  }
  const days = Math.floor(diff / (1000 * 60 * 60 * 24))
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24)
  const minutes = Math.floor((diff / (1000 * 60)) % 60)
  return { days, hours, minutes, ended: false }
}

export default function PromoCountdown({ endAt, className = '' }: PromoCountdownProps) {
  const endMs = Date.parse(endAt)
  const [timeLeft, setTimeLeft] = useState<TimeLeft | null>(null)

  useEffect(() => {
    setTimeLeft(computeTimeLeft(endMs))
    const timer = window.setInterval(() => {
      setTimeLeft(computeTimeLeft(endMs))
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [endMs])

  if (!timeLeft) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-[#19C3A6] ${className}`}
      >
        Ends Jan 15, 2027 (11:59 PM EST)
      </span>
    )
  }

  if (timeLeft.ended) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-[#9CA3AF] ${className}`}
      >
        Offer Ended
      </span>
    )
  }

  return (
    <span
      className={`inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider ${className}`}
      aria-label={`Ends in ${timeLeft.days} days, ${timeLeft.hours} hours, ${timeLeft.minutes} minutes`}
    >
      <span className="rounded bg-white/10 px-2 py-0.5 text-white font-bold">{timeLeft.days}d</span>
      <span className="rounded bg-white/10 px-2 py-0.5 text-white font-bold">
        {timeLeft.hours}h
      </span>
      <span className="rounded bg-white/10 px-2 py-0.5 text-white font-bold">
        {timeLeft.minutes}m
      </span>
      <span className="text-[#C9CDD2]">left (EST)</span>
    </span>
  )
}

'use client'

import React from 'react'
import {
  buildContactHref,
  contactChannelsConfig,
  getContactAriaLabel,
  getEnabledChannels,
  type ContactChannel,
  type ContactLinkParams,
  type ContactLocation,
} from '@/lib/contact-channels'
import { trackContactClick } from '@/lib/analytics'

export interface ContactChannelButtonsProps {
  variant: 'card' | 'product' | 'buttons' | 'footer'
  location: ContactLocation
  linkParams?: Omit<ContactLinkParams, 'location'>
  productName?: string
  category?: string
  pageType?: string
  caption?: string
  whatsappLabel?: string
  telegramLabel?: string
  className?: string
}

function getChannelSurfaceClasses(channel: ContactChannel): string {
  const style = contactChannelsConfig.iconStyle || 'brand'
  if (style === 'mono') {
    return 'bg-[#0E1116] text-white hover:bg-[#232832]'
  }
  if (style === 'themed') {
    return 'bg-accent text-white hover:bg-accent-hover'
  }
  return channel === 'whatsapp'
    ? 'bg-[#25D366] text-white hover:bg-[#1EBE5D]'
    : 'bg-[#229ED9] text-white hover:bg-[#1A8BC2]'
}

function ChannelGlyph({ channel, size = 18 }: { channel: ContactChannel; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <use href={channel === 'whatsapp' ? '#icon-whatsapp' : '#icon-telegram'} />
    </svg>
  )
}

export default function ContactChannelButtons({
  variant,
  location,
  linkParams = {},
  productName,
  category,
  pageType,
  caption,
  whatsappLabel = 'Chat on WhatsApp',
  telegramLabel = 'Message on Telegram',
  className = '',
}: ContactChannelButtonsProps) {
  const channels = getEnabledChannels()
  if (channels.length === 0) return null

  const handleClick = (channel: ContactChannel) => {
    trackContactClick({
      channel,
      location,
      product_id: linkParams.productId,
      category: category || linkParams.category,
      page_type: pageType || linkParams.context || 'general',
    })
  }

  if (variant === 'card') {
    return (
      <div
        className={`flex h-11 items-center justify-between gap-2 pt-1 border-t border-[#F6F5F1] ${className}`}
      >
        <span className="text-[11px] font-medium text-[#5B6470] truncate">
          {caption || 'Ask about this'}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {channels.map((ch) => {
            const href = buildContactHref(ch, { ...linkParams, location })
            const label = getContactAriaLabel(ch, productName)
            return (
              <a
                key={ch}
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                aria-label={label}
                title={label}
                onClick={() => handleClick(ch)}
                className="group inline-flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full shadow-sm transition-transform duration-150 group-hover:-translate-y-0.5 ${getChannelSurfaceClasses(ch)}`}
                >
                  <ChannelGlyph channel={ch} size={18} />
                </span>
              </a>
            )
          })}
        </div>
      </div>
    )
  }

  if (variant === 'product') {
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E3E1DA] bg-white px-4 py-2.5 ${className}`}
      >
        <span className="text-xs font-semibold text-[#0E1116]">
          {caption || 'Ask about this product'}
        </span>
        <div className="flex items-center gap-2">
          {channels.map((ch) => {
            const href = buildContactHref(ch, { ...linkParams, location })
            const label = getContactAriaLabel(ch, productName)
            return (
              <a
                key={ch}
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                aria-label={label}
                title={label}
                onClick={() => handleClick(ch)}
                className={`inline-flex h-11 w-11 items-center justify-center rounded-full shadow-sm transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-accent ${getChannelSurfaceClasses(ch)}`}
              >
                <ChannelGlyph channel={ch} size={20} />
              </a>
            )
          })}
        </div>
      </div>
    )
  }

  if (variant === 'footer') {
    return (
      <div className={`flex items-center gap-2 ${className}`}>
        {channels.map((ch) => {
          const href = buildContactHref(ch, { ...linkParams, location })
          const label = getContactAriaLabel(ch, productName)
          return (
            <a
              key={ch}
              href={href}
              target="_blank"
              rel="noopener noreferrer nofollow"
              aria-label={label}
              title={label}
              onClick={() => handleClick(ch)}
              className={`inline-flex h-11 w-11 items-center justify-center rounded-full shadow-sm transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-accent-on-dark ${getChannelSurfaceClasses(ch)}`}
            >
              <ChannelGlyph channel={ch} size={20} />
            </a>
          )
        })}
      </div>
    )
  }

  // variant === 'buttons'
  return (
    <div className={`flex flex-wrap items-center gap-2.5 ${className}`}>
      {channels.map((ch) => {
        const href = buildContactHref(ch, { ...linkParams, location })
        const label = getContactAriaLabel(ch, productName)
        const text = ch === 'whatsapp' ? whatsappLabel : telegramLabel
        return (
          <a
            key={ch}
            href={href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            aria-label={label}
            title={label}
            onClick={() => handleClick(ch)}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md px-4 py-2.5 font-display text-xs font-bold uppercase tracking-wider shadow-sm transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-accent ${getChannelSurfaceClasses(ch)}`}
          >
            <ChannelGlyph channel={ch} size={18} />
            <span>{text}</span>
          </a>
        )
      })}
    </div>
  )
}

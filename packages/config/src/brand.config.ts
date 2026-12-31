/**
 * ──────────────────────────────────────────────────────
 *  brand.config.ts — Single source of truth for brand identity
 *  Change the values here and every app in the monorepo updates.
 *  Import via: import { brand } from '@pharmaqo/config/brand'
 * ──────────────────────────────────────────────────────
 */

export const brand = {
  /** Display name shown to customers */
  name: 'Pharmaqo',

  /** Legal / trading name */
  legalName: 'Pharmaqo Labs USA LLC',

  /** Short tagline used in meta tags and hero sections */
  tagline: 'Performance Fuel. Science Led.',

  /** Domain (no protocol) */
  domain: 'pharmaqolabss.com',

  /** Full base URL */
  url: 'https://pharmaqolabss.com',

  /** Support contact (phone/WhatsApp/Telegram live in server env vars only, never client bundles) */
  support: {
    email: 'info@pharmaqolabss.com',
    phone: '',
    whatsapp: '',
  },

  /** Social handles */
  social: {
    instagram: '@pharmaqo',
    twitter: '@pharmaqo',
  },

  /** ISO 4217 currency code */
  currency: 'USD',

  /** Default locale */
  locale: 'en-US',

  /** Design tokens — also mirrored in Tailwind config */
  colors: {
    ink: '#0E1116',
    paper: '#F6F5F1',
    surface: '#FFFFFF',
    accent: '#5D0261',
    accentBright: '#690278',
    accentHover: '#47014A',
    accentForeground: '#FFFFFF',
    accentSoft: '#F5EAF8',
    accentInk: '#5D0261',
    accentOnDark: '#D98CE6',
    muted: '#5B6470',
    border: '#E3E1DA',
    success: '#1F9D55',
    warning: '#D98A00',
    error: '#D64545',
  },

  /** Typography */
  fonts: {
    display: 'Barlow Condensed',
    body: 'Inter',
  },
} as const

export type Brand = typeof brand

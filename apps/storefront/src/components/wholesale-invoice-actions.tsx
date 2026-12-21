'use client'

import React, { useState } from 'react'
import { Download, FileSpreadsheet, Mail } from 'lucide-react'
import type { WholesalePricingConfig } from '@pharmaqo/calculators'
import { buildWholesaleInvoiceData, type InvoiceLineInput } from '@/lib/wholesale-invoice'
import { trackWholesaleEvent } from '@/lib/analytics'

interface WholesaleInvoiceActionsProps {
  items: InvoiceLineInput[]
  config: WholesalePricingConfig
}

function escapeCsvCell(val: string | number): string {
  const s = String(val)
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

export default function WholesaleInvoiceActions({ items, config }: WholesaleInvoiceActionsProps) {
  const [downloading, setDownloading] = useState(false)
  const [invoiceFeedback, setInvoiceFeedback] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)
  const [showEmailPanel, setShowEmailPanel] = useState(false)
  const [recipientEmail, setRecipientEmail] = useState('')
  const [buyerName, setBuyerName] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [invoiceNotes, setInvoiceNotes] = useState('')
  const [copyToStore, setCopyToStore] = useState(false)
  const [honeypot, setHoneypot] = useState('')
  const [sendingEmail, setSendingEmail] = useState(false)
  const [emailStatus, setEmailStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const disabled = items.length === 0

  const handleDownloadInvoice = async () => {
    if (disabled || downloading) return
    setInvoiceFeedback(null)
    setDownloadError(null)
    setDownloading(true)
    trackWholesaleEvent('invoice_download_click', { skuCount: items.length })

    try {
      const res = await fetch('/api/wholesale/invoice/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: buyerName.trim() || undefined,
          companyName: companyName.trim() || undefined,
          customerEmail: recipientEmail.trim() || undefined,
          notes: invoiceNotes.trim() || undefined,
          items: items.map((it) => ({
            productId: it.product.id,
            variant: it.variant || 'Standard',
            quantity: it.quantity,
          })),
        }),
      })

      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(errPayload.error || 'Could not generate invoice PDF.')
      }

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const refHeader = res.headers.get('X-Invoice-Reference') || 'PROFORMA'
      const filename = `Invoice-Pharmaqo-${refHeader}-${new Date().toISOString().slice(0, 10)}.pdf`

      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      anchor.rel = 'noopener'
      document.body.appendChild(anchor)
      anchor.click()
      document.body.removeChild(anchor)

      // Fallback for iOS Safari / browsers that ignore download attribute on blob URLs
      if (/iPad|iPhone|iPod/i.test(navigator.userAgent)) {
        window.open(url, '_blank', 'noopener,noreferrer')
      }

      window.setTimeout(() => URL.revokeObjectURL(url), 5000)
      trackWholesaleEvent('invoice_generated', { reference: refHeader, skuCount: items.length })
      setInvoiceFeedback(
        `Downloaded ${filename} (${items.length} SKU${items.length === 1 ? '' : 's'}).`,
      )
    } catch (err: unknown) {
      setDownloadError(
        err instanceof Error ? err.message : 'Failed to download invoice. Please retry.',
      )
    } finally {
      setDownloading(false)
    }
  }

  const handleExportCsv = () => {
    if (disabled) return
    const invoice = buildWholesaleInvoiceData({
      items,
      config,
      customerName: buyerName || undefined,
      companyName: companyName || undefined,
    })
    const headers = [
      'SKU',
      'Product',
      'Category',
      'Variant',
      'Quantity',
      'Tier',
      'Unit Price (USD)',
      'Line Total (USD)',
    ]
    const rows = invoice.lines.map((l) => [
      l.handle,
      l.productName,
      l.category,
      l.variant,
      l.quantity,
      `${l.tierLabel}${l.discountPercent > 0 ? ` (-${l.discountPercent}%)` : ''}`,
      (l.unitPriceMinor / 100).toFixed(2),
      (l.lineTotalMinor / 100).toFixed(2),
    ])
    const csv = [headers, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Pharmaqo-Items-${invoice.reference}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  const handleSendInvoiceEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    if (disabled || sendingEmail) return
    setEmailStatus(null)
    setSendingEmail(true)
    trackWholesaleEvent('invoice_email_submit', { skuCount: items.length, copyToStore })
    try {
      const res = await fetch('/api/wholesale/invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientEmail: recipientEmail.trim(),
          customerName: buyerName.trim(),
          companyName: companyName.trim(),
          notes: invoiceNotes.trim(),
          copyToStore,
          website: honeypot,
          items: items.map((it) => ({
            productId: it.product.id,
            variant: it.variant || 'Standard',
            quantity: it.quantity,
          })),
        }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        error?: string
        reference?: string
        delivery?: { customer?: { sent?: boolean; error?: string } }
      }
      if (!res.ok || !data.ok) {
        setEmailStatus({
          type: 'err',
          text: data.error || 'Could not send invoice email. Please check your email address.',
        })
      } else {
        trackWholesaleEvent('invoice_email_sent', { reference: data.reference })
        if (data.delivery?.customer?.sent) {
          setEmailStatus({
            type: 'ok',
            text: `Invoice sent to ${recipientEmail.trim()} (Ref: ${data.reference}).`,
          })
        } else {
          setEmailStatus({
            type: 'ok',
            text: `Invoice ${data.reference} generated for ${recipientEmail.trim()} (${data.delivery?.customer?.error || 'email delivery queued'}).`,
          })
        }
      }
    } catch {
      setEmailStatus({ type: 'err', text: 'Network error while emailing invoice. Please retry.' })
    } finally {
      setSendingEmail(false)
    }
  }

  return (
    <div className="flex flex-col gap-2.5">
      <button
        type="button"
        onClick={handleDownloadInvoice}
        disabled={disabled || downloading}
        className="w-full min-h-[48px] px-4 rounded-md bg-[#0E1116] text-[#F6F5F1] font-display font-bold text-xs uppercase tracking-wider hover:bg-black transition-colors shadow-sm disabled:opacity-45 flex items-center justify-center gap-2"
      >
        <Download size={15} aria-hidden="true" />
        {downloading ? 'Generating Proforma PDF...' : 'Download your invoice'}
      </button>

      <button
        type="button"
        onClick={() => setShowEmailPanel((prev) => !prev)}
        disabled={disabled}
        className="w-full min-h-[44px] px-4 rounded-md border border-[#5D0261]/40 bg-[#F5EAF8] text-[#5D0261] font-display font-bold text-xs uppercase tracking-wider hover:bg-[#5D0261] hover:text-white transition-colors disabled:opacity-45 flex items-center justify-center gap-2"
      >
        <Mail size={15} aria-hidden="true" />
        {showEmailPanel ? 'Hide Email Invoice Form' : 'Send invoice by email'}
      </button>

      {!disabled && (
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#5B6470] underline hover:text-[#0E1116] py-1"
        >
          <FileSpreadsheet size={13} aria-hidden="true" />
          Export items as Excel (CSV)
        </button>
      )}

      {disabled && (
        <p className="text-[11px] text-[#5B6470] text-center">
          Select products to create your invoice.
        </p>
      )}

      {showEmailPanel && !disabled && (
        <form
          onSubmit={handleSendInvoiceEmail}
          className="rounded-xl border border-[#5D0261]/30 bg-paper/60 p-3.5 flex flex-col gap-2.5 text-xs"
        >
          <div className="font-display font-bold uppercase tracking-wider text-[#5D0261] text-[11px]">
            Email Proforma PDF Invoice
          </div>
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="hidden"
            aria-hidden="true"
          />
          <input
            type="email"
            required
            value={recipientEmail}
            onChange={(e) => setRecipientEmail(e.target.value)}
            placeholder="Recipient email *"
            aria-label="Recipient email for invoice"
            className="h-10 rounded border border-[#CFCDC5] bg-white px-3 text-xs text-[#0E1116] focus:border-accent focus:outline-none"
          />
          <input
            type="text"
            value={buyerName}
            onChange={(e) => setBuyerName(e.target.value)}
            placeholder="Your name (optional)"
            aria-label="Your name"
            className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs text-[#0E1116] focus:border-accent focus:outline-none"
          />
          <input
            type="text"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Company / Gym name (optional)"
            aria-label="Company or organisation name"
            className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs text-[#0E1116] focus:border-accent focus:outline-none"
          />
          <input
            type="text"
            value={invoiceNotes}
            onChange={(e) => setInvoiceNotes(e.target.value)}
            placeholder="PO / delivery note (optional)"
            aria-label="Invoice notes"
            className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs text-[#0E1116] focus:border-accent focus:outline-none"
          />
          <label className="flex items-start gap-2 text-[11px] text-[#3D4650] cursor-pointer">
            <input
              type="checkbox"
              checked={copyToStore}
              onChange={(e) => setCopyToStore(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 accent-[#5D0261]"
            />
            <span>
              Send a copy of this request to Pharmaqo so they can contact me about this order.
            </span>
          </label>
          <button
            type="submit"
            disabled={sendingEmail}
            className="min-h-[42px] px-4 rounded-md bg-accent text-white font-display font-bold text-xs uppercase tracking-wider hover:bg-accent-hover transition-colors disabled:opacity-50"
          >
            {sendingEmail ? 'Sending Proforma PDF...' : 'Email Proforma PDF Now'}
          </button>
        </form>
      )}

      <div aria-live="polite" className="space-y-2">
        {invoiceFeedback && (
          <p className="text-xs font-semibold text-[#0E1116] bg-[#DCFCE7] border border-[#166534]/20 rounded-md p-3">
            ✓ {invoiceFeedback}
          </p>
        )}

        {downloadError && (
          <p className="text-xs font-semibold text-[#991B1B] bg-[#FEE2E2] border border-[#991B1B]/25 rounded-md p-3">
            ⚠ {downloadError}
          </p>
        )}

        {emailStatus && (
          <p
            className={`text-xs font-semibold rounded-md p-3 border ${
              emailStatus.type === 'ok'
                ? 'bg-[#DCFCE7] text-[#166534] border-[#166534]/25'
                : 'bg-[#FEE2E2] text-[#991B1B] border-[#991B1B]/25'
            }`}
          >
            {emailStatus.type === 'ok' ? '✓ ' : '⚠ '}
            {emailStatus.text}
          </p>
        )}
      </div>
    </div>
  )
}

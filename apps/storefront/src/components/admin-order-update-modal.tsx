'use client'

import React, { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  HelpCircle,
  Mail,
  MessageSquare,
  Paperclip,
  Send,
  Truck,
  X,
} from 'lucide-react'
import type { WholesalePricingConfig } from '@pharmaqo/calculators'
import { formatWholesalePrice } from '@/lib/wholesale'
import { getPaymentMethodLabel } from '@/lib/payment-methods'
import type { OrderStatus, WholesaleOrderRecord } from '@/lib/wholesale-server'

type UpdateType = 'payment' | 'tracking' | 'message' | 'request'

interface CarrierOption {
  id: string
  label: string
  trackingUrlPattern: string
}

interface PreviewResponse {
  previewId: string
  renderedHtmlHash: string
  subject: string
  html: string
  text: string
  recipient: { name: string; email: string; masked: string }
  warnings: string[]
  blockedReason: string | null
  bankDetailsChanged: boolean
  attachmentsMeta: {
    filename: string
    mimeType: string
    sizeBytes: number
    isGeneratedInvoice?: boolean
  }[]
}

interface UploadedAttachment {
  filename: string
  contentBase64: string
  sizeBytes: number
}

interface AdminOrderUpdateModalProps {
  order: WholesaleOrderRecord
  wholesaleConfig: WholesalePricingConfig
  onClose: () => void
  onSent: (updatedOrder?: WholesaleOrderRecord | null) => void
}

const TYPE_CARDS: {
  id: UpdateType
  title: string
  desc: string
  subtypes: { id: string; label: string }[]
}[] = [
  {
    id: 'payment',
    title: 'Payment details',
    desc: 'Send bank transfer details, reminder, link, or payment received confirmation.',
    subtypes: [
      { id: 'payment_instructions', label: 'Payment instructions' },
      { id: 'payment_reminder', label: 'Payment reminder' },
      { id: 'payment_link', label: 'Payment link' },
      { id: 'payment_received', label: 'Payment received confirmation' },
    ],
  },
  {
    id: 'tracking',
    title: 'Tracking & delivery',
    desc: 'Share carrier, tracking number, estimated delivery, partial shipment, or delay notice.',
    subtypes: [
      { id: 'shipped', label: 'Shipped' },
      { id: 'out_for_delivery', label: 'Out for delivery' },
      { id: 'pickup_ready', label: 'Ready for pickup' },
      { id: 'delivery_delay', label: 'Delivery delay' },
      { id: 'delivered', label: 'Delivered' },
    ],
  },
  {
    id: 'message',
    title: 'Custom message',
    desc: 'Stock updates, substitutions, apologies, or order-specific messages.',
    subtypes: [{ id: 'custom_message', label: 'Custom order message' }],
  },
  {
    id: 'request',
    title: 'Request info / confirm',
    desc: 'Ask for address confirmation, phone number, variant choice, or a decision.',
    subtypes: [
      { id: 'address_confirmation', label: 'Address confirmation' },
      { id: 'phone_needed', label: 'Phone number needed' },
      { id: 'order_decision', label: 'Decision / substitution' },
    ],
  },
]

function makeUpdateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `upd_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
  }
  return `upd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export default function AdminOrderUpdateModal({
  order,
  wholesaleConfig,
  onClose,
  onSent,
}: AdminOrderUpdateModalProps) {
  const [step, setStep] = useState<'type' | 'fields' | 'preview'>('type')
  const [updateId] = useState<string>(() => makeUpdateId())
  const [type, setType] = useState<UpdateType>('tracking')
  const [subtype, setSubtype] = useState('shipped')
  const [carriers, setCarriers] = useState<CarrierOption[]>([
    { id: 'USPS', label: 'USPS', trackingUrlPattern: '' },
    { id: 'UPS', label: 'UPS', trackingUrlPattern: '' },
    { id: 'FedEx', label: 'FedEx', trackingUrlPattern: '' },
    { id: 'DHL', label: 'DHL', trackingUrlPattern: '' },
    { id: 'Other', label: 'Other carrier', trackingUrlPattern: '' },
  ])
  const [canConfirmPayment, setCanConfirmPayment] = useState(false)

  // Shared editable fields
  const [subject, setSubject] = useState('')
  const [note, setNote] = useState('')
  const [attachOrderInvoicePdf, setAttachOrderInvoicePdf] = useState(false)
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([])
  const [alsoUpdateStatus, setAlsoUpdateStatus] = useState<OrderStatus | ''>('')
  const [copyToAdmin, setCopyToAdmin] = useState(false)

  // Payment fields
  const [paymentMethod, setPaymentMethod] = useState(getPaymentMethodLabel(order.paymentMethod))
  const [bankName, setBankName] = useState('')
  const [accountName, setAccountName] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [routingOrIban, setRoutingOrIban] = useState('')
  const [paymentReference, setPaymentReference] = useState(order.reference)
  const [dueDate, setDueDate] = useState('')
  const [instructionsText, setInstructionsText] = useState('')
  const [proofMethod, setProofMethod] = useState('Reply directly to this email with your receipt.')
  const [paymentLinkUrl, setPaymentLinkUrl] = useState('')

  // Tracking fields
  const [carrier, setCarrier] = useState(order.shipment?.carrier || 'USPS')
  const [trackingNumber, setTrackingNumber] = useState(order.shipment?.trackingNumber || '')
  const [trackingUrl, setTrackingUrl] = useState(order.shipment?.trackingUrl || '')
  const [shippedDate, setShippedDate] = useState(
    order.shipment?.shippedDate || new Date().toISOString().slice(0, 10),
  )
  const [estimatedDelivery, setEstimatedDelivery] = useState(
    order.shipment?.estimatedDelivery || '',
  )
  const [pickupLocation, setPickupLocation] = useState('')
  const [pickupHours, setPickupHours] = useState('')
  const [delayReason, setDelayReason] = useState('')
  const [includedLineKeys, setIncludedLineKeys] = useState<string[]>(() =>
    order.lines.map((l) => `${l.productId}::${l.variant}`),
  )

  // Custom message fields
  const [headline, setHeadline] = useState(`Update on Order ${order.reference}`)
  const [bodyHtml, setBodyHtml] = useState('')
  const [ctaLabel, setCtaLabel] = useState('')
  const [ctaUrl, setCtaUrl] = useState('')

  // Request fields
  const [requestTopic, setRequestTopic] = useState('Please confirm your shipping address')
  const [questionText, setQuestionText] = useState('')
  const [responseDeadline, setResponseDeadline] = useState('')

  // Preview & send state
  const [preview, setPreview] = useState<PreviewResponse | null>(null)
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile' | 'text'>('desktop')
  const [revealEmail, setRevealEmail] = useState(false)
  const [confirmBankDetailsChecked, setConfirmBankDetailsChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [sentDone, setSentDone] = useState(false)

  useEffect(() => {
    let active = true
    fetch(`/api/admin/orders/${encodeURIComponent(order.id)}/updates`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return
        if (Array.isArray(data.carriers) && data.carriers.length > 0) {
          setCarriers(data.carriers)
        }
        if (typeof data.canConfirmPayment === 'boolean') {
          setCanConfirmPayment(data.canConfirmPayment)
        }
        if (data.lastPaymentDetails) {
          if (data.lastPaymentDetails.bankName) setBankName(data.lastPaymentDetails.bankName)
          if (data.lastPaymentDetails.accountName) {
            setAccountName(data.lastPaymentDetails.accountName)
          }
          if (data.lastPaymentDetails.accountNumber) {
            setAccountNumber(data.lastPaymentDetails.accountNumber)
          }
          if (data.lastPaymentDetails.routingOrIban) {
            setRoutingOrIban(data.lastPaymentDetails.routingOrIban)
          }
        }
      })
      .catch(() => {
        // Ignore initial metadata fetch error
      })
    return () => {
      active = false
    }
  }, [order.id])

  const handleSelectType = (nextType: UpdateType) => {
    setType(nextType)
    const def = TYPE_CARDS.find((c) => c.id === nextType)
    setSubtype(def?.subtypes[0]?.id || '')
    setAlsoUpdateStatus('')
    setSubject(
      nextType === 'payment'
        ? `Payment details for your order ${order.reference}`
        : nextType === 'tracking'
          ? `Your order ${order.reference} has shipped: tracking inside`
          : nextType === 'request'
            ? `Action needed: please confirm your details for order ${order.reference}`
            : `An update on your order ${order.reference}`,
    )
    setError(null)
    setPreview(null)
    setStep('fields')
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    setError(null)
    const next: UploadedAttachment[] = []
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        setError(`"${file.name}" exceeds the 5 MB limit.`)
        return
      }
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Could not read file.'))
        reader.readAsDataURL(file)
      })
      next.push({ filename: file.name, contentBase64: b64, sizeBytes: file.size })
    }
    setAttachments((prev) => [...prev, ...next])
    e.target.value = ''
  }

  const buildPayload = () => ({
    updateId,
    type,
    subtype,
    subject: subject.trim() || undefined,
    note: note.trim() || undefined,
    attachOrderInvoicePdf,
    attachments: attachments.map((a) => ({
      filename: a.filename,
      contentBase64: a.contentBase64,
    })),
    alsoUpdateStatus: alsoUpdateStatus || null,
    copyToAdmin,
    confirmBankDetailsChecked,
    structuredFields:
      type === 'payment'
        ? {
            paymentMethod,
            bankName,
            accountName,
            accountNumber,
            routingOrIban,
            paymentReference,
            dueDate,
            instructionsText,
            proofMethod,
            paymentLinkUrl,
          }
        : type === 'tracking'
          ? {
              carrier,
              trackingNumber,
              trackingUrl,
              shippedDate,
              estimatedDelivery,
              includedLineKeys,
              pickupLocation,
              pickupHours,
              delayReason,
            }
          : type === 'request'
            ? {
                requestTopic,
                questionText,
                responseDeadline,
                responseMethod: 'reply' as const,
              }
            : {
                headline,
                bodyHtml,
                ctaLabel,
                ctaUrl,
              },
  })

  const handlePreview = async () => {
    setBusy(true)
    setError(null)
    setStatusMessage(null)
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(order.id)}/updates/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload()),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Could not generate preview.')
        return
      }
      setPreview(data as PreviewResponse)
      setStep('preview')
    } catch {
      setError('Network error while generating preview.')
    } finally {
      setBusy(false)
    }
  }

  const handleSend = async (testOnly = false) => {
    if (!preview) return
    if (!testOnly && type === 'payment' && !confirmBankDetailsChecked) {
      setError('Please check the box confirming account details are correct.')
      return
    }
    setBusy(true)
    setError(null)
    setStatusMessage(null)
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(order.id)}/updates/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...buildPayload(),
          previewId: preview.previewId,
          testOnly,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Failed to send email.')
        return
      }
      if (testOnly) {
        setStatusMessage(
          data.ok
            ? 'Test email sent to your admin address.'
            : `Test send skipped/failed: ${data.testResult?.error || 'Check RESEND_API_KEY.'}`,
        )
        return
      }
      setSentDone(true)
      setStatusMessage(
        data.ok
          ? `Update email sent to ${order.customerEmail}.`
          : `Update saved (${data.delivery?.channel || 'skipped'}): ${data.delivery?.error || 'Check RESEND_API_KEY.'}`,
      )
      onSent(data.order || null)
    } catch {
      setError('Network error while sending email.')
    } finally {
      setBusy(false)
    }
  }

  const activeTypeDef = TYPE_CARDS.find((c) => c.id === type)
  const suggestedStatusOptions: { value: OrderStatus; label: string }[] =
    type === 'tracking'
      ? [{ value: 'shipped', label: 'Shipped' }]
      : type === 'payment' && subtype === 'payment_received' && canConfirmPayment
        ? [{ value: 'paid', label: 'Paid' }]
        : []

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Send update to customer for order ${order.reference}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6 overflow-y-auto"
    >
      <div className="bg-white rounded-2xl border border-[#E3E1DA] shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#E3E1DA] bg-[#F6F5F1]">
          <div>
            <h2 className="font-display font-bold text-lg uppercase text-[#0E1116]">
              Send update to customer · {order.reference}
            </h2>
            <p className="text-xs text-[#5B6470]">
              {order.customerName} · {formatWholesalePrice(order.totalMinor, wholesaleConfig)} ·
              Status: <strong>{(order.status || 'pending_payment').replace('_', ' ')}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="h-9 w-9 rounded-md border border-[#CFCDC5] bg-white flex items-center justify-center text-[#0E1116] hover:bg-paper"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-error/40 bg-error/10 px-3.5 py-2.5 text-xs font-semibold text-error flex items-start gap-2"
            >
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="rounded-lg border border-[#166534]/30 bg-[#DCFCE7] px-3.5 py-2.5 text-xs font-semibold text-[#166534] flex items-start gap-2"
            >
              <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* Step 1: Choose Update Type */}
          {step === 'type' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {TYPE_CARDS.map((card) => {
                const Icon =
                  card.id === 'payment'
                    ? CreditCard
                    : card.id === 'tracking'
                      ? Truck
                      : card.id === 'request'
                        ? HelpCircle
                        : MessageSquare
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleSelectType(card.id)}
                    className="text-left rounded-xl border border-[#E3E1DA] bg-paper/50 hover:border-[#5D0261] hover:bg-[#F5EAF8]/40 p-4 transition-colors flex flex-col gap-2"
                  >
                    <div className="flex items-center gap-2 text-[#5D0261] font-display font-bold uppercase text-sm">
                      <Icon size={17} aria-hidden="true" />
                      <span>{card.title}</span>
                    </div>
                    <p className="text-xs text-[#3D4650] leading-relaxed">{card.desc}</p>
                  </button>
                )
              })}
            </div>
          )}

          {/* Step 2: Fields */}
          {step === 'fields' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#5B6470] mb-1">
                    Subtype
                  </label>
                  <select
                    value={subtype}
                    onChange={(e) => setSubtype(e.target.value)}
                    className="w-full h-10 rounded-md border border-[#CFCDC5] px-3 text-xs bg-white"
                  >
                    {activeTypeDef?.subtypes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#5B6470] mb-1">
                    Email Subject ({subject.length}/180)
                  </label>
                  <input
                    type="text"
                    maxLength={180}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full h-10 rounded-md border border-[#CFCDC5] px-3 text-xs"
                  />
                </div>
              </div>

              {type === 'payment' && (
                <div className="rounded-xl border border-[#E3E1DA] bg-paper/40 p-4 space-y-3">
                  <div className="text-xs font-bold text-[#0E1116]">
                    Locked from server: {order.reference} ·{' '}
                    {formatWholesalePrice(order.totalMinor, wholesaleConfig)} ({order.currency})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="Payment method"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Bank name"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Account name"
                      value={accountName}
                      onChange={(e) => setAccountName(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Account number"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Routing / IBAN / SWIFT (optional)"
                      value={routingOrIban}
                      onChange={(e) => setRoutingOrIban(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Payment reference"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Due date (optional)"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                    <input
                      type="url"
                      placeholder="HTTPS payment link (optional)"
                      value={paymentLinkUrl}
                      onChange={(e) => setPaymentLinkUrl(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Additional payment instructions..."
                    value={instructionsText}
                    onChange={(e) => setInstructionsText(e.target.value)}
                    className="w-full rounded border border-[#CFCDC5] bg-white p-2.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="How to send proof of payment"
                    value={proofMethod}
                    onChange={(e) => setProofMethod(e.target.value)}
                    className="w-full h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                  />
                </div>
              )}

              {type === 'tracking' && (
                <div className="rounded-xl border border-[#E3E1DA] bg-paper/40 p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={carrier}
                      onChange={(e) => setCarrier(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    >
                      {carriers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Tracking number"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                    <input
                      type="url"
                      placeholder="Tracking URL (auto-built if blank)"
                      value={trackingUrl}
                      onChange={(e) => setTrackingUrl(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                    <input
                      type="date"
                      value={shippedDate}
                      onChange={(e) => setShippedDate(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Estimated delivery (e.g. Dec 29–31)"
                      value={estimatedDelivery}
                      onChange={(e) => setEstimatedDelivery(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                    />
                    {subtype === 'pickup_ready' && (
                      <>
                        <input
                          type="text"
                          placeholder="Pickup location"
                          value={pickupLocation}
                          onChange={(e) => setPickupLocation(e.target.value)}
                          className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Pickup hours"
                          value={pickupHours}
                          onChange={(e) => setPickupHours(e.target.value)}
                          className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                        />
                      </>
                    )}
                    {subtype === 'delivery_delay' && (
                      <input
                        type="text"
                        placeholder="Delay reason / note"
                        value={delayReason}
                        onChange={(e) => setDelayReason(e.target.value)}
                        className="h-9 rounded border border-[#CFCDC5] bg-white px-3 text-xs"
                      />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase text-[#5B6470]">
                      Items included in this shipment
                    </div>
                    {order.lines.map((l) => {
                      const key = `${l.productId}::${l.variant}`
                      const checked = includedLineKeys.includes(key)
                      return (
                        <label
                          key={key}
                          className="flex items-center gap-2 text-xs text-[#0E1116] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setIncludedLineKeys((prev) =>
                                e.target.checked ? [...prev, key] : prev.filter((k) => k !== key),
                              )
                            }
                            className="accent-[#5D0261]"
                          />
                          <span>
                            {l.productName} ({l.variant}) × {l.quantity}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}

              {type === 'message' && (
                <div className="space-y-3">
                  <input
                    type="text"
                    placeholder="Headline"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    className="w-full h-9 rounded border border-[#CFCDC5] px-3 text-xs"
                  />
                  <textarea
                    rows={5}
                    placeholder="Message body (supports safe HTML: <p>, <strong>, <em>, <ul>, <li>, <a href='https://...'>)..."
                    value={bodyHtml}
                    onChange={(e) => setBodyHtml(e.target.value)}
                    className="w-full rounded border border-[#CFCDC5] p-3 text-xs"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="Optional button label"
                      value={ctaLabel}
                      onChange={(e) => setCtaLabel(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] px-3 text-xs"
                    />
                    <input
                      type="url"
                      placeholder="Optional HTTPS button URL"
                      value={ctaUrl}
                      onChange={(e) => setCtaUrl(e.target.value)}
                      className="h-9 rounded border border-[#CFCDC5] px-3 text-xs"
                    />
                  </div>
                </div>
              )}

              {type === 'request' && (
                <div className="space-y-3">
                  <input
                    type="text"
                    placeholder="What is needed (e.g. Address confirmation)"
                    value={requestTopic}
                    onChange={(e) => setRequestTopic(e.target.value)}
                    className="w-full h-9 rounded border border-[#CFCDC5] px-3 text-xs"
                  />
                  <textarea
                    rows={4}
                    placeholder="Question for the customer (never ask for passwords or full card numbers)..."
                    value={questionText}
                    onChange={(e) => setQuestionText(e.target.value)}
                    className="w-full rounded border border-[#CFCDC5] p-3 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Response deadline (optional)"
                    value={responseDeadline}
                    onChange={(e) => setResponseDeadline(e.target.value)}
                    className="w-full h-9 rounded border border-[#CFCDC5] px-3 text-xs"
                  />
                </div>
              )}

              {/* Personal note */}
              <div>
                <div className="flex justify-between text-[11px] font-bold uppercase text-[#5B6470] mb-1">
                  <span>Optional Personal Note</span>
                  <span>{note.length} / 1000</span>
                </div>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional plain-text note from the team..."
                  className="w-full rounded border border-[#CFCDC5] p-2.5 text-xs"
                />
              </div>

              {/* Attachments */}
              <div className="rounded-xl border border-[#E3E1DA] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#0E1116] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={attachOrderInvoicePdf}
                      onChange={(e) => setAttachOrderInvoicePdf(e.target.checked)}
                      className="accent-[#5D0261]"
                    />
                    <FileText size={14} className="text-[#5D0261]" />
                    <span>Attach Order Invoice (PDF)</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#CFCDC5] bg-paper text-xs font-bold cursor-pointer hover:border-[#5D0261]">
                    <Paperclip size={13} />
                    <span>Add file (PDF/PNG/JPG)</span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                      multiple
                      onChange={(e) => void handleFileChange(e)}
                      className="hidden"
                    />
                  </label>
                </div>
                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {attachments.map((att, idx) => (
                      <span
                        key={`${att.filename}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-paper border border-[#E3E1DA] text-[11px]"
                      >
                        {att.filename} ({Math.round(att.sizeBytes / 1024)} KB)
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-error font-bold"
                          aria-label={`Remove ${att.filename}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional status & copy checkboxes */}
              <div className="flex flex-col gap-2 text-xs">
                {suggestedStatusOptions.map((opt) => (
                  <label key={opt.value} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alsoUpdateStatus === opt.value}
                      onChange={(e) => setAlsoUpdateStatus(e.target.checked ? opt.value : '')}
                      className="accent-[#5D0261]"
                    />
                    <span>
                      Also update order status to <strong>{opt.label}</strong> (sends only one email
                      — suppresses automatic status email)
                    </span>
                  </label>
                ))}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={copyToAdmin}
                    onChange={(e) => setCopyToAdmin(e.target.checked)}
                    className="accent-[#5D0261]"
                  />
                  <span>Send me a copy (separate email prefixed [Copy], never CC&apos;d)</span>
                </label>
              </div>
            </div>
          )}

          {/* Step 3: Mandatory Preview & Confirm */}
          {step === 'preview' && preview && (
            <div className="space-y-4">
              {preview.blockedReason && (
                <div
                  role="alert"
                  className="rounded-lg border border-error bg-error/10 p-3 text-xs font-bold text-error"
                >
                  ⛔ Blocked: {preview.blockedReason}
                </div>
              )}

              {preview.warnings.length > 0 && (
                <div className="rounded-lg border border-[#F59E0B] bg-[#FEF3C7] p-3 space-y-1 text-xs text-[#92400E]">
                  {preview.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-1.5 font-semibold">
                      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-paper rounded-lg p-3 border border-[#E3E1DA]">
                <div>
                  <strong>To:</strong> {preview.recipient.name}{' '}
                  <button
                    type="button"
                    onClick={() => setRevealEmail((v) => !v)}
                    className="underline text-[#5D0261]"
                  >
                    {revealEmail ? preview.recipient.email : preview.recipient.masked}
                  </button>
                  <div className="mt-0.5">
                    <strong>Subject:</strong> {preview.subject}
                  </div>
                  {preview.attachmentsMeta.length > 0 && (
                    <div className="mt-0.5 text-[#5B6470]">
                      <strong>Attachments:</strong>{' '}
                      {preview.attachmentsMeta.map((a) => a.filename).join(', ')}
                    </div>
                  )}
                </div>
                <div className="flex gap-1.5">
                  {(['desktop', 'mobile', 'text'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPreviewMode(m)}
                      className={`px-2.5 py-1 rounded text-[11px] font-bold uppercase border ${
                        previewMode === m
                          ? 'bg-[#0E1116] text-white border-[#0E1116]'
                          : 'bg-white text-[#5B6470] border-[#CFCDC5]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {previewMode === 'text' ? (
                <pre className="rounded-xl border border-[#E3E1DA] bg-[#F6F5F1] p-4 text-[11px] whitespace-pre-wrap max-h-96 overflow-y-auto font-mono">
                  {preview.text}
                </pre>
              ) : (
                <div className="flex justify-center bg-[#ECEAE4] rounded-xl p-3 border border-[#E3E1DA]">
                  <iframe
                    title="Branded email preview"
                    sandbox=""
                    srcDoc={preview.html}
                    className={`bg-white rounded-lg border border-[#E3E1DA] h-[420px] ${
                      previewMode === 'mobile' ? 'w-[340px]' : 'w-full'
                    }`}
                  />
                </div>
              )}

              {type === 'payment' && !sentDone && (
                <label className="flex items-start gap-2 rounded-lg border border-[#5D0261]/40 bg-[#F5EAF8] p-3 text-xs font-semibold text-[#0E1116] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmBankDetailsChecked}
                    onChange={(e) => setConfirmBankDetailsChecked(e.target.checked)}
                    className="mt-0.5 accent-[#5D0261]"
                  />
                  <span>I have checked the account details are correct.</span>
                </label>
              )}

              <p className="text-xs font-semibold text-[#0E1116]">
                Send this <strong>{type}</strong> email to <strong>{order.customerName}</strong> (
                {order.customerEmail}) for order <strong>{order.reference}</strong>?
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-[#E3E1DA] bg-[#F6F5F1]">
          <div className="flex gap-2">
            {step === 'fields' && (
              <button
                type="button"
                onClick={() => setStep('type')}
                className="h-10 px-4 rounded-md border border-[#CFCDC5] bg-white text-xs font-bold text-[#0E1116]"
              >
                ← Back
              </button>
            )}
            {step === 'preview' && !sentDone && (
              <button
                type="button"
                onClick={() => setStep('fields')}
                className="h-10 px-4 rounded-md border border-[#CFCDC5] bg-white text-xs font-bold text-[#0E1116]"
              >
                ← Edit
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {step === 'fields' && (
              <button
                type="button"
                onClick={() => void handlePreview()}
                disabled={busy}
                className="h-10 px-5 rounded-md bg-[#0E1116] text-white text-xs font-display font-bold uppercase tracking-wider flex items-center gap-1.5 disabled:opacity-50"
              >
                <Eye size={14} />
                {busy ? 'Rendering...' : 'Preview email'}
              </button>
            )}
            {step === 'preview' && !sentDone && (
              <>
                <button
                  type="button"
                  onClick={() => void handleSend(true)}
                  disabled={busy}
                  className="h-10 px-4 rounded-md border border-[#5D0261] bg-white text-[#5D0261] text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Mail size={14} />
                  Send test to me
                </button>
                <button
                  type="button"
                  onClick={() => void handleSend(false)}
                  disabled={busy || Boolean(preview?.blockedReason)}
                  className="h-10 px-5 rounded-md bg-accent text-white text-xs font-display font-bold uppercase tracking-wider flex items-center gap-1.5 disabled:opacity-45"
                >
                  <Send size={14} />
                  {busy ? 'Sending...' : 'Confirm & Send'}
                </button>
              </>
            )}
            {sentDone && (
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-5 rounded-md bg-[#0E1116] text-white text-xs font-display font-bold uppercase tracking-wider"
              >
                Done
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

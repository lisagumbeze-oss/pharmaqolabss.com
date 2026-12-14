export type PaymentMethod = 'cash_app' | 'zelle' | 'chime' | 'bank_transfer' | 'crypto'

export const NON_CRYPTO_MIN_SUBTOTAL_MINOR = 10000 // $100.00

export interface PaymentMethodOption {
  id: PaymentMethod
  label: string
  shortLabel: string
  badge?: string
  checkoutDescription: string
  postOrderInstruction: string
}

export const PAYMENT_METHOD_OPTIONS: PaymentMethodOption[] = [
  {
    id: 'cash_app',
    label: 'Cash App',
    shortLabel: 'Cash App',
    checkoutDescription:
      'Pay fast via Cash App ($Cashtag). Payment details will be shared on WhatsApp (+1 (912) 838-9469) or email after placing your order.',
    postOrderInstruction:
      'Kindly contact us via WhatsApp (+1 (912) 838-9469, WhatsApp only) or email to receive our Cash App ($Cashtag) payment details.',
  },
  {
    id: 'zelle',
    label: 'Zelle',
    shortLabel: 'Zelle',
    checkoutDescription:
      'Pay directly from your US bank via Zelle. Recipient details will be shared on WhatsApp (+1 (912) 838-9469) or email after placing your order.',
    postOrderInstruction:
      'Kindly contact us via WhatsApp (+1 (912) 838-9469, WhatsApp only) or email to receive our Zelle payment details.',
  },
  {
    id: 'chime',
    label: 'Chime',
    shortLabel: 'Chime',
    checkoutDescription:
      'Pay instantly via Chime Pay Anyone. Details will be shared on WhatsApp (+1 (912) 838-9469) or email after placing your order.',
    postOrderInstruction:
      'Kindly contact us via WhatsApp (+1 (912) 838-9469, WhatsApp only) or email to receive our Chime payment details.',
  },
  {
    id: 'bank_transfer',
    label: 'Bank Transfer',
    shortLabel: 'Bank Transfer',
    checkoutDescription:
      'Pay via US domestic ACH / wire or international bank transfer. Details will be shared on WhatsApp (+1 (912) 838-9469) or email after placing your order.',
    postOrderInstruction:
      'Kindly contact us via WhatsApp (+1 (912) 838-9469, WhatsApp only) or email for bank transfer details after placing your order.',
  },
  {
    id: 'crypto',
    label: 'Cryptocurrency',
    shortLabel: 'Crypto (-5%)',
    badge: '5% OFF',
    checkoutDescription:
      'Save 5% when you pay with Cryptocurrency (BTC, USDT, USDC). Wallet details will be shared via WhatsApp (+1 (912) 838-9469) or email after placing your order.',
    postOrderInstruction:
      'Kindly contact us via WhatsApp (+1 (912) 838-9469, WhatsApp only) or email to receive our cryptocurrency wallet details.',
  },
]

const VALID_METHODS = new Set<PaymentMethod>([
  'cash_app',
  'zelle',
  'chime',
  'bank_transfer',
  'crypto',
])

export function isValidPaymentMethod(val: unknown): val is PaymentMethod {
  return typeof val === 'string' && VALID_METHODS.has(val as PaymentMethod)
}

export function normalizePaymentMethod(
  val: unknown,
  fallback: PaymentMethod = 'crypto',
): PaymentMethod {
  return isValidPaymentMethod(val) ? val : fallback
}

export function getPaymentMethodLabel(method: PaymentMethod | string): string {
  const found = PAYMENT_METHOD_OPTIONS.find((m) => m.id === method)
  return found ? found.label : 'Bank Transfer'
}

export function getPaymentMethodShortLabel(method: PaymentMethod | string): string {
  const found = PAYMENT_METHOD_OPTIONS.find((m) => m.id === method)
  return found ? found.shortLabel : 'Bank Transfer'
}

export function getPaymentMethodInstruction(
  method: PaymentMethod | string,
  reference: string,
): string {
  const found = PAYMENT_METHOD_OPTIONS.find((m) => m.id === method)
  const base =
    found?.postOrderInstruction ||
    'Kindly contact us via WhatsApp (+1 (912) 838-9469, WhatsApp only) or email for payment details.'
  return `${base} Quote reference ${reference}.`
}

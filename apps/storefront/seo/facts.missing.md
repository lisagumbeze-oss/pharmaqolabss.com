# Missing Facts Checklist (`seo/facts.missing.md`)

Questions that require any of the unverified facts below are marked `status: "needs-fact"` in `seo/questions.json` and are **not published** until verified details are supplied by the store owner and added to `seo/facts.json`.

## Sitewide & Operations

- [ ] **Order tracking portal URL & tracking email timeline**: Exact URL or steps customers use to track USPS, UPS, FedEx, and DHL parcels after dispatch, and how many hours after dispatch tracking numbers are emailed.
- [ ] **Customer support working hours**: Exact USA opening days/hours (e.g. Mon–Fri 9:00–17:00 EST) for email and WhatsApp responses.
- [ ] **Refund processing timeframe**: Exact number of business days for Chime, Bank Transfer, Zelle, Gift Card, and Cryptocurrency refunds after a returned parcel is received.
- [ ] **Discreet packaging details**: Exact packaging specification (plain unbranded box/envelope, sender label format) if you want to answer packaging/privacy questions.
- [ ] **Local pickup / physical retail store**: Confirm explicitly whether in-person collection is unavailable (online-only fulfillment from US warehouse/office address).
- [ ] **Out-of-stock restock schedule**: Typical restock cadence or back-in-stock notification availability.
- [ ] **Free shipping threshold (if any)**: Confirm whether any order value qualifies for free USA or international shipping, or if flat courier rates always apply.
- [ ] **Wholesale distributor / reseller application terms**: Formal reseller requirements, territory rules, and payment terms for recurring B2B accounts beyond the 500+ unit inquiry form.
- [ ] **Invoice / order receipt download**: Where customers obtain a downloadable pro-forma invoice or order receipt (emailed automatically vs requested via support).

## Product-Level Gaps

- [ ] **Missing structured `specs` on ~77 products**: Add verified `specs` (concentration, pack size/vial volume/tablet count, storage temperature, shelf life) in `src/lib/pharmaqo_catalog.json` to unlock richer product-specific Q&A automatically on the next `questions:build`.
- [ ] **Verified product-specific storage & shelf-life guidance**: Confirm standard storage guidance per category (injectables, orals, peptides/HGH, SARMs) before enabling storage questions sitewide.
- [ ] **Batch code authenticity guide**: Confirm exact steps/URL if Pharmaqo Labs uses a scratch-off verification code in addition to the 6-character batch lookup on `/batch-results`.

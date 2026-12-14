# Seasonal Promo Plan — Winter / Year-End & New Year Kickoff (2026-12-14)

- **Store:** `pharmaqolabss.com` (Pharmaqo Labs USA LLC, Wilmington, DE)
- **Date & Timezone:** 2026-12-14 (`America/New_York`)
- **Catalog Baseline:** 101 products, min `$40.51`, median `$63.50`, mean `$107.92`, max `$784.86`
- **Existing Mechanics:** Automatic bulk tiers (5% at 10+, 10% at 50+, 15% at 100+) + 5% Crypto checkout discount + USA Standard Shipping (`$15.00` USPS Priority) / Express (`$35.00` UPS/FedEx).

---

## Ranked Promo Ideas (8–12 Evaluated)

|  Rank | Idea & Mechanic                                        | Occasion                    | Margin / AOV Math (Assumed 45–55% Gross Margin)                                                                                                                                 | Risk & Mitigation                                                                 | Status                      |
| ----: | ------------------------------------------------------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------- |
| **1** | **Spend $150+, Save 10% (Best-of vs Bulk)**            | Year-End & New Year Kickoff | Median item `$63.50`: 2 items = `$127` -> pushes basket to 3 items (`$190.50` -> `$171.45` net). +35% AOV lift; max discount capped at 10% retail / 15% bulk (< 20% guardrail). | Margin erosion if stacked with 15% bulk -> prevented via strict **best-of** rule. | **SELECTED (Hero)**         |
| **2** | **Free USA Standard Shipping at $175+**                | Holiday Dispatch & New Year | Waives `$15.00` USPS Priority at `$175+` (≤ 8.57% of order revenue). Fixes legacy `$40` cart-only banner mismatch.                                                              | Express (`$35`) & international excluded to protect shipping margin.              | **SELECTED (Supporting 1)** |
| **3** | **5% Extra Crypto Checkout Savings**                   | Ongoing / Year-End          | Existing 5% off BTC/USDT/USDC subtotal; lowers payment fees vs card/fiat rails.                                                                                                 | Highlighted honestly alongside spend tier.                                        | **SELECTED (Supporting 2)** |
|     4 | PHARMAGRADE Stack Spotlight (Auto Bulk at 10+)         | New Year Training           | High-ticket category (`$192–$784`) drives immediate `$150+` & `$175+` qualification.                                                                                            | Featured on `/deals` without extra markdown.                                      | Featured on `/deals`        |
|     5 | Presidents' Day 72-Hour Flash Offer ($200+ -> 12% off) | Feb 12–16, 2027             | Higher threshold protects margin on Q1 payday weekend.                                                                                                                          | Hold for Feb 2027 run.                                                            | Next Up                     |
|     6 | Payday Weekend Bundle Builder Spotlight                | Jan 29–Feb 1, 2027          | Focus on 2-SKU complementary stacks (e.g., Test + PCT).                                                                                                                         | Hold for Jan/Feb run.                                                             | Next Up                     |
|     7 | Early Spring Conditioning Edit (SARMs & Cut Prep)      | Mar 1–14, 2027              | Category-focused seasonal merchandising.                                                                                                                                        | Hold for March 2027 run.                                                          | Next Up                     |
|     8 | BOGO 50% Off Select Orals                              | —                           | Effective 25% discount on 2 units exceeds 20% guardrail without cost data.                                                                                                      | Rejected (exceeds 20% guardrail).                                                 | Rejected                    |
|     9 | Sitewide 20% Off                                       | —                           | Too deep across low-ticket items and erodes wholesale differentiation.                                                                                                          | Rejected (margin risk).                                                           | Rejected                    |

---

## Guardrails Applied

- **Max item discount:** `15%` (well below `20%` default guardrail).
- **Stacking:** `stackWithWholesale: false` and `stackWithSale: false` (**best-of** rule — cart gets whichever discount is larger, never stacked). `stackWithCrypto: true` (existing 5% crypto checkout savings).
- **Free Shipping:** `US` + `standard` USPS Priority (`$15.00`) only, unlocked at `$175.00+` post-promo subtotal.
- **Kill Switch:** `PROMO_AUTOMATION_ENABLED=false` or `enabled: false` in `seo/promo.config.json`.

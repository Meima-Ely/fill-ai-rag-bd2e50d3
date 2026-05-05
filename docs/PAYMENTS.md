# Payments

## Provider

**Stripe**, accessed through Lovable Payments (managed). The real Stripe secret key never leaves Lovable's connector gateway — server code only sees an opaque connection key (`STRIPE_SANDBOX_API_KEY` / `STRIPE_LIVE_API_KEY`).

## Plans

| Plan | Price | Stripe `lookup_key` |
|---|---|---|
| Free | 0 € | — |
| **Pro** | 29 €/mo | `pro_monthly` |
| Enterprise | Custom | — (sales-led) |

Products are created with the `payments--batch_create_product` Lovable tool. Sandbox products auto-sync to live on publish.

## Compliance handling

`managed_payments: { enabled: true }` is set on every checkout session. Stripe handles end-to-end tax compliance (VAT calc + collection + filing + remittance) for buyers in ~80 supported countries — the seller pays an extra 3.5 % per transaction. For buyers outside that set, Stripe still calculates and collects tax; the seller files manually.

## Flow — new subscription

```text
Browser
  ├── click "Subscribe to Pro"
  └── useStripeCheckout.openCheckout({ priceId: "pro_monthly", userId, customerEmail, returnUrl })
        │
        ▼
Edge fn create-checkout
  ├── lookup price by lookup_key
  ├── stripe.checkout.sessions.create({ ui_mode: "embedded_page", managed_payments, subscription_data: { metadata: { userId } } })
  └── return { clientSecret }
        │
        ▼
Browser
  └── EmbeddedCheckout (Stripe iframe) → user pays
        │
        ▼
Stripe
  └── POST /stripe-webhook?env=sandbox  (customer.subscription.created)
        │
        ▼
Edge fn stripe-webhook
  ├── verify signature
  ├── extract userId from metadata
  ├── upsert public.subscriptions
  │      (status, price_id (lookup_key), current_period_end, cancel_at_period_end, environment)
  └── 200 OK
        │
        ▼
Postgres realtime → useSubscription → UI updates badges + buttons
```

## Flow — manage / cancel / renew

```text
Browser
  └── click "Manage subscription" or "Invoice history"
        │
        ▼
Edge fn create-portal-session  (verifies JWT)
  ├── find latest stripe_customer_id for user (env-scoped)
  └── stripe.billingPortal.sessions.create → return { url }
        │
        ▼
Browser → window.open(url, "_blank")
        │
        ▼
Stripe Customer Portal (cancel / update card / view invoices / renew)
        │
        ▼
Stripe → /stripe-webhook (customer.subscription.updated|deleted)
        │
        ▼
Postgres updated → realtime → UI reflects new state
```

## Environments

- **Sandbox** — `VITE_PAYMENTS_CLIENT_TOKEN` starts with `pk_test_`. Use test cards.
- **Live** — `VITE_PAYMENTS_CLIENT_TOKEN` starts with `pk_live_`. Activated when the user completes Stripe go-live.

The frontend infers the environment from the token prefix and passes it to every server call. The webhook uses `?env=` from the URL. The `subscriptions` table includes an `environment` column so sandbox and live coexist; **all reads must filter by `environment`**.

## Test mode banner

`<PaymentTestModeBanner />` is mounted at the root of `<BrowserRouter>` in `App.tsx`. It renders nothing in live mode. In sandbox mode it shows an orange bar warning users that payments are test-only.

## Test cards

| Scenario | Card |
|---|---|
| Success | `4242 4242 4242 4242` |
| Decline | `4000 0000 0000 0002` |
| 3DS required | `4000 0025 0000 3155` |

CVC: any 3 digits. Expiry: any future date.

## Going live

1. **Stripe → Onboard** (KYC/KYB).
2. Lovable provisions `STRIPE_LIVE_API_KEY` + `PAYMENTS_LIVE_WEBHOOK_SECRET`.
3. Publish the project — products auto-sync, `.env.production` gets the live token.
4. Verify a real 1 € payment, then refund.

Use `payments--get_go_live_status` in Lovable to track progress.

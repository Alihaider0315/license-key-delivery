# License Key Delivery — Shopify App

Sell **game codes, software license keys, eSIM codes and gift vouchers**
without hand-delivering every order. Keep a pool of keys for each product
variant; the moment an order is paid, the right number of keys is assigned
from the pool, recorded against the order, and **shown to the buyer on the
thank-you page and the order status page** with a copy button. A key is
never delivered twice, and if a pool runs short mid-order the gap is
flagged for you instead of failing silently.

**Free and unlimited.** The established key-delivery apps cap their free
plans at ~10 orders a month and paywall CSV import. This app has no caps:
unlimited pools, unlimited keys, unlimited orders, and CSV import is
free.

Built by Ali Haider (Digitrix) from Shopify's official Remix app
template. App #8 in the Digitrix Shopify portfolio.

## Features

- **Key pools per variant** — create a pool for any product variant
  (product picker fed by the Admin GraphQL API), with live
  available/delivered counts and a **low-pool warning** when fewer than
  5 keys remain.
- **Add keys your way** — type a single key, paste a batch (one per
  line), or **import a CSV** (first column = key; header row skipped;
  duplicates already in the pool are skipped). Delete undelivered keys
  or whole pools. **Export available keys as CSV** any time for a
  backup/audit copy (up to 5,000 per file); delivered keys are never
  included — they belong to the customers who bought them.
- **Automatic delivery on `orders/paid`** — quantity-aware assignment
  (quantity 3 → 3 keys), oldest keys first, **idempotent**: webhook
  retries never double-assign because keys already recorded for the
  order + line item are counted first.
- **Shortfall flagging** — if a pool runs out mid-order, the available
  keys are still delivered and a shortfall record (order, product,
  requested vs delivered) is flagged on the Assignments page so the
  merchant can top up and send the rest manually.
- **Customer-facing delivery** — a checkout/customer-account UI extension
  (`extensions/license-key-delivery`, targets
  `purchase.thank-you.block.render` +
  `customer-account.order-status.block.render`, works on every plan
  except Starter) shows the buyer their key(s) with copy-to-clipboard.
  Keys are fetched from the app backend (`/api/license-keys`)
  authenticated by a Shopify session token, and the backend only reveals
  a key when the buyer proves the order is theirs (customer id in the
  token and/or the order's random confirmation number) — order ids alone
  never unlock a key. While the `orders/paid` webhook is still in flight
  the block shows a "being prepared" state and polls briefly; a shortfall
  shows an honest "the store will follow up" notice; orders without keys
  render nothing. The merchant places the block in the checkout editor
  and sets its **App backend URL** setting to the app's production URL.
  Note: keys assigned before this feature existed have no buyer-identity
  stamp and are not shown to customers (they remain on the Assignments
  page); new assignments are stamped automatically.
- **Assignments page** — the latest 100 deliveries: order, product, the
  key delivered, and when.
- **Home dashboard** — pool count, keys ready, keys delivered, and
  low-pool warnings at a glance.
- **GDPR compliance webhooks** — `customers/data_request` and
  `customers/redact` acknowledge with 200 (the app stores no customer
  personal data — records are keyed by shop, variant and order id);
  `shop/redact` deletes the shop's sessions, pools, keys and shortfall
  records.
- **Scopes** — `read_products,read_orders` only (see
  `shopify.app.toml`).

> Limits: delivery is shown on the thank-you and order status pages.
> The app does **not** send email — there is no email delivery, and the
> buyer finds their key on those two pages (the order status page stays
> reachable from the order confirmation email link and the customer
> account). Publishing the extension also requires the app's
> **network access** capability to be requested/approved in the Partner
> Dashboard, and the block's App backend URL setting to point at the
> hosted app.

## Setup (local development)

You need a **free Shopify Partner account** (partners.shopify.com) and a
development store.

```bash
npm install
# Link to the Partner app once it exists (shopify.app.toml intentionally
# carries no client_id until the Partner app is created):
npx @shopify/cli@latest app config link
npm run dev
```

Set the environment variables described in `.env.example`
(`SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SHOPIFY_APP_URL`, `SCOPES`,
`DATABASE_URL` — Postgres).

## Hosting

See **HOSTING.md** — Vercel + Neon Postgres, the same pattern as the
other Digitrix apps. Build command:
`npx prisma generate && npx prisma migrate deploy && npm run build`.

## Tech

Remix (Vite) + Polaris + Prisma/Postgres, Shopify API 2026-04,
`@shopify/shopify-app-remix`. CSS is minified with esbuild (see
`vite.config.ts`) because lightningcss cannot parse Polaris's
custom-media rules.

---

## Built by Ali Haider

Senior Full Stack Developer & WordPress expert from Karachi — founder of [Digitrix](https://digitrix.net) and [ToolsVato](https://toolsvato.com). 48+ live projects (24 WordPress/Shopify + 24 JavaScript/MERN), 8 free Shopify apps.

Hire me / see the full portfolio: [alihaiderdev.netlify.app](https://alihaiderdev.netlify.app/?utm_source=github&utm_medium=referral)

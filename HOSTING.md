# Hosting — License Key Delivery (Vercel + Neon Postgres)

This app is a Remix (Vite) Shopify app. Vercel auto-detects the Remix
framework when the GitHub repo is imported — no `vercel.json` is needed.
The `start` script in `package.json` (`remix-serve`) is only for
self-hosting and is ignored by Vercel.

## Vercel project settings

- **Framework Preset:** Remix (auto-detected)
- **Build Command (override):** `npx prisma generate && npx prisma migrate deploy && npm run build`
- **Root Directory:** repository root

## Environment variables (Vercel → Settings → Environment Variables)

Set these for the Production **and** Preview environments (Preview too,
so Dependabot preview deployments can build — learned on
preorder-manager, 2026-12-07). Names only — never commit values.

| Name | Value source |
| --- | --- |
| `SHOPIFY_API_KEY` | The app's public `client_id` from `shopify.app.toml` (filled in once the Partner app exists and the config is linked). |
| `SHOPIFY_API_SECRET` | Partner Dashboard → Apps → License Key Delivery → Settings → Client secret. Never write this value in any file or chat. |
| `SHOPIFY_APP_URL` | The Vercel deployment URL (e.g. `https://license-key-delivery-<...>.vercel.app` or the custom domain). Only known after the first deploy — set it, then redeploy once. |
| `SCOPES` | Copy the scopes string from `shopify.app.toml`: `read_products,read_orders` |
| `DATABASE_URL` | Neon Postgres connection string for this app's Neon project/database (pooled connection string is fine). |

## Database migrations

Migrations run as part of the Vercel build command above
(`prisma migrate deploy`). The initial Postgres migration lives in
`prisma/migrations/20261208000000_init_postgres/` (creates the `Session`
table used by `PrismaSessionStorage`, plus `KeyPool`, `LicenseKey` and
`KeyShortfall`). To run migrations manually from a local checkout
instead, set the production `DATABASE_URL` and run:

```bash
npx prisma migrate deploy
```

## After the first deploy

1. Set `SHOPIFY_APP_URL` in Vercel to the deployment URL and redeploy.
2. In the Shopify Partner Dashboard (Apps → License Key Delivery →
   Settings), set:
   - **App URL:** the same value as `SHOPIFY_APP_URL`
   - **Allowed redirection URL(s):**
     - `<SHOPIFY_APP_URL>/auth/callback`
     - `<SHOPIFY_APP_URL>/auth/shopify/callback`
     - `<SHOPIFY_APP_URL>/api/auth/callback`
3. Install the app on the dev store (Ali Apps Test) and run a smoke test:
   open the embedded admin, create a pool for a test product variant,
   add a few keys, place a paid test order and check the Assignments
   page records the delivery.

## Notes / risks

- `shopify.app.toml` currently carries no `client_id`,
  `application_url` or `[auth]` redirect configuration, so the App URL
  and allowed redirection URLs must be set in the Partner Dashboard
  (step 2 above). If the config is later linked via
  `shopify app config link`, keep the two in sync.
- Webhook URLs in `shopify.app.toml` are relative paths, so they follow
  `SHOPIFY_APP_URL` automatically.
- The `orders/paid` webhook is idempotent, so Vercel cold starts or
  Shopify retries cannot double-deliver a key.

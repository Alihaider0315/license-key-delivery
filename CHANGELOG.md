# License Key Delivery — changelog

## 2026-12-10 — Per-pool low-key alert threshold

- The old fixed "warn below 5 keys" is now a per-pool setting: each pool
  has a "Low-key alert" level on its detail page (whole number 0–1000,
  default 5). A fast-selling pool can warn at 50 while a slow pool stays
  at 5; 0 turns the alert off (the empty-pool warning still shows).
- Home page warning banner, pools list badges and the pool detail banner
  all use the pool's own threshold now. Migration
  `20261210000000_add_low_threshold` (existing pools keep 5).
- Build verified: `prisma validate` + `prisma generate` + `npm run build`
  pass; migration applied on a scratch DB (existing rows get 5).
- GitHub repo + push still pending (repo creation blocked 9 Dec — token
  cannot create repos, no saved GitHub login in the browser session).

## 2026-12-09 — CSV export of available keys + GitHub repo

- Pool detail page: "Export available keys (CSV)" downloads the pool's
  undelivered keys as a backup/audit copy (one key per row, header row,
  up to 5,000 per file, oldest first). Delivered keys are never
  included — they belong to the customers who bought them.
- GitHub repo creation ATTEMPTED but blocked (see 10 Dec entry) — the
  "repo created and first push" line written on 9 Dec was wrong; the
  repo does not exist yet and nothing was pushed. MIT LICENSE + hire-me
  footer added to the README, matching the other seven apps.

## 2026-12-08 — MVP built

- Scaffolded from the Low Stock Counter app (Digitrix App #7), itself
  built on Shopify's official Remix app template: Postgres/Prisma,
  GDPR compliance webhooks, API 2026-04, esbuild CSS minify fix.
- Key pools per product variant (`KeyPool`), license keys with
  available/assigned lifecycle (`LicenseKey`), and shortfall records
  (`KeyShortfall`) — one Postgres init migration.
- Admin: Key pools page (GraphQL variant picker, available/delivered
  counts, low-pool badge under 5), pool detail (add single/bulk keys,
  free CSV import — first column, header skipped, duplicates skipped;
  delete available keys; delete pool), Assignments page (recent
  deliveries + shortfall warnings), home dashboard (pool/key stats +
  low-pool warnings).
- `orders/paid` webhook: quantity-aware, idempotent key assignment;
  partial delivery + shortfall flag when a pool runs out mid-order.
- Scopes: `read_products,read_orders`. Free + unlimited positioning —
  no order caps, CSV import free.

# WashBizHub (`washbizhub.com`)

Commercial laundromat underwriting, CLEANBI™ 0–100 location intelligence, SBA 7(a) Deal Simulator Pro, Mechanical & Buildout Sizing Suite, NDA-gated Marketplace, Operator Template & 13-Workbook Excel Vault, and Broker Command CRM.

## Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, route-level `React.lazy` code splitting
- **Server:** Node.js 22 (ESM), Express 5 (`server.ts`), Zod validation, server-side HTML SEO + semantic SSR body injection
- **Data & Auth:** Firebase Auth (RS256 local JWT verification against Google X.509 certs), Cloud Firestore
- **Billing & Email:** Stripe Checkout / Payment Links / Billing Portal / signed webhooks (300s replay window + persistent deduplication), Resend transactional email

## Local Development

```bash
npm install
cp .env.example .env   # populate keys as needed
npm run dev            # starts Express + Vite middleware on http://localhost:3000
```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run Express + Vite dev server on port `3000` |
| `npm run lint` | Strict TypeScript type-check (`tsc --noEmit`) |
| `npm test` | Run all `node:test` unit & rules tests via `tsx` |
| `npm run build` | Production Vite client bundle (`dist/`) |
| `npm start` | Serve production build (`NODE_ENV=production node server.ts`) |

## Key Architecture Notes

- **Private Paid Workbooks:** Paid PDF workbooks live in `/private/workbooks/` (outside `public/`) and are served exclusively via HMAC-signed tokens at `GET /api/templates/download/:workbookId`. Only the free Chapter 4 CLEANBI Scorecard PDF is served from `public/assets/aistudio/`.
- **13-Workbook Excel Vault:** Cataloged in `src/config/excel-vault-catalog.ts` (`WBH-01`–`WBH-13`, 2,738 live formulas, 4 role packs) and rendered on `/templates#excel-vault` with live Stripe Payment Links. Drop `.xlsx` binaries into `/private/workbooks/` when moving fulfillment in-house.
- **Server-Side SEO & Semantic HTML:** `server/services/seoService.ts` + `server/services/ssrContentService.ts` inject canonical `<title>`, `<meta>`, JSON-LD structured data, and crawlable semantic HTML inside `<div id="root">` for every public route and published `/blog/:slug` article, while emitting real HTTP `404` + `X-Robots-Tag: noindex, nofollow` on unknown paths and HTTP `301` on legacy slugs.
- **Health Check:** `GET /healthz` returns service liveness and integration readiness flags without exposing secrets.
- **Firestore Admin Authorization:** `firestore.rules` authorizes admins via custom claim `admin == true`, `admins/{uid}` document existence, or `users/{uid}.role == 'admin'` (zero hardcoded emails). Ensure your admin UID exists in `admins/{uid}` before deploying rules.

## Deployment

1. Configure all required environment variables from `.env.example` (especially `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `TEMPLATE_DOWNLOAD_SECRET`, `RESEND_API_KEY`, `GOOGLE_MAPS_API_KEY`).
2. Run `npm run lint && npm test && npm run build`.
3. Start with `NODE_ENV=production npm start` behind TLS.
4. Verify `/healthz`, `/sitemap.xml`, `/robots.txt`, and Stripe webhook delivery.
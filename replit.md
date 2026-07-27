# BilletCI — Ticket Marketplace

A full-stack ticket marketplace web app for Côte d'Ivoire. Users can browse events (concerts, festivals, sport), select tickets, pay via Mobile Money (Orange Money, MTN MoMo, Wave, Flooz) or card, and access QR-code tickets post-purchase.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080, served at /api)
- `pnpm --filter @workspace/ticket-marketplace run dev` — run the frontend (served at /)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — sync Drizzle schema to Supabase (optional; prefer `supabase/schema.sql`)
- Required env: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` (Supabase), `SESSION_SECRET` — JWT signing secret

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite + Tailwind CSS + shadcn/ui + framer-motion + wouter
- API: Express 5
- DB: Supabase (schema via `supabase/schema.sql`, API via Drizzle + `DATABASE_URL`)
- Auth: JWT (stored in localStorage as `auth_token`)
- QR Codes: `qrcode.react`
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — OpenAPI spec (source of truth for all API contracts)
- `lib/api-client-react/src/generated/` — Generated React Query hooks
- `lib/api-zod/src/generated/` — Generated Zod schemas for server validation
- `lib/db/src/schema/` — Drizzle table definitions
  - `users.ts`, `events.ts`, `ticket_types.ts`, `cart_items.ts`, `orders.ts`, `order_items.ts`, `tickets.ts`, `reviews.ts`, `promo_codes.ts`
- `artifacts/api-server/src/routes/` — Express route handlers
  - `auth.ts`, `events.ts`, `cart.ts`, `orders.ts`, `tickets.ts`, `reviews.ts`, `payments.ts`
- `artifacts/ticket-marketplace/src/` — React frontend

## Architecture decisions

- JWT auth stored in localStorage; `custom-fetch.ts` automatically attaches the Bearer token to all API calls
- Cart uses `userId` (when logged in) or `x-session-id` header (guest); both cart paths clear on order creation
- Payment flow is simulated — Mobile Money returns a `transactionId` that must be verified via `/api/payments/verify`; order status changes from `pending` to `paid` on verify
- QR codes are generated as `TICKET-{orderId}-{ticketTypeId}-{uuid}` strings; frontend renders them as scannable QR images via `qrcode.react`
- Events served at fixed paths before dynamic `/:id` to avoid route conflicts (e.g. `/events/featured` before `/events/:id`)

## Product

- Landing page with featured events hero carousel, category navigation, horizontal-scroll event rows (Netflix-style)
- Search & filter: keyword, category, city, date range, price order
- Event detail page with ticket type selection, QR-enabled ticket purchasing
- Full checkout flow: cart → holder info → payment method (Orange Money, MTN MoMo, Wave, Flooz, card) → confirmation
- My Tickets section with QR code display and ticket transfer
- Account management with order history

## User preferences

- Landing page: Netflix-style layout with full-screen cinematic hero carousel, horizontal scroll category rows, glassmorphism (frosted glass) visual effects on dark background
- Organizer space: glassmorphism dashboard with stat cards and event management
- Navbar: transparent/floating over dark hero, becomes glass-dark on scroll

## Gotchas

- Always run `pnpm --filter @workspace/api-spec run codegen` after editing the OpenAPI spec
- The events router defines `/events/featured`, `/events/categories`, `/events/upcoming`, and `/events/recommendations` BEFORE `/events/:id` — order matters in Express 5
- `qrcode.react` must be in `devDependencies` of `artifacts/ticket-marketplace/package.json`
- Admin plateforme : `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `SESSION_SECRET` obligatoires dans `.env`

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

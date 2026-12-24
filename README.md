# AURIVON — Local Jewellery. Delivered Today.

Multi-vendor marketplace for artificial, fashion, imitation, oxidised, gold-plated, bridal, and festive jewellery.

## Structure
- `frontend/` — React + TypeScript + Tailwind CSS (Customer Website, Jeweller Portal, Admin Panel)
- `supabase/migrations/` — PostgreSQL + PostGIS schema, strict RLS & privacy isolation, atomic stock RPCs, 11 seeded categories
- `supabase/functions/` — Supabase Edge Functions for Razorpay orders/verification/webhooks, modular delivery partner integration, and audited admin actions

## Environment Setup
1. Copy `.env.example` to `frontend/.env` and fill in your Supabase URL, Anon Key, and Razorpay Test Key ID.
2. Run migrations in `supabase/migrations/` (`001` through `004`) against your Supabase project.
3. Set Edge Function secrets (`SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and delivery partner credentials once selected).
4. Start frontend locally: `cd frontend && npm run dev`.

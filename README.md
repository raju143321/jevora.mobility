# JEVORA — Pay Fair. Earn Full. Ride Smart.

**Zero-Commission Ride Booking & Mobility Platform — Andhra Pradesh, India**

JEVORA connects passengers and Auto Captains with transparent, server-calculated road-distance fares and **₹0 per-ride commission**. Captains keep **100% of every agreed ride fare** and subscribe to admin-configurable weekly or monthly passes.

---

## Architecture & Documentation

- [Project Audit](docs/project-audit.md)
- [Implementation Roadmap](docs/implementation-roadmap.md)
- [High-Level Architecture](docs/architecture/high-level-architecture.md)
- [System Design Specification](docs/architecture/system-design.md)

---

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and provide your Supabase project URL and anon key:
   ```bash
   cp .env.example .env
   ```

3. **Apply Supabase SQL migrations (in order):**
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_security.sql`
   - `supabase/migrations/0003_matching_and_fare_rpc.sql`
   - `supabase/migrations/0004_seed_ap_config.sql`

4. **Deploy Supabase Edge Functions (optional server HTTP endpoints):**
   - `calculate-fare`, `match-booking`, `accept-offer`, `subscription-checkout`, `competitor-benchmark`

5. **Run verification & dev server:**
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   npm run dev
   ```

---

## Role-Based Portals

- **Passenger (`/passenger`)**: Real geolocation, interactive Leaflet map, real OSRM road route & server fare breakdown before booking, booking lifecycle, live assigned-captain tracking, ride history & digital receipts, ratings, trip sharing, emergency SOS, trusted contacts, support.
- **Auto Captain (`/captain`)**: Registration & vehicle details, 7-status legal document verification & resubmission, weekly/monthly subscription passes, 7-gate online eligibility enforcement, incoming offers with atomic acceptance, ride lifecycle controls with 4-digit start OTP, ₹0 commission earnings ledger.
- **Administrator (`/admin`)**: Captain & document verification queue, configurable subscription pricing, configurable city fare tariffs & calculation logs, authorized competitor benchmark dashboard, AP service areas.
- **Customer Support (`/support`)**: Live Emergency SOS incident desk, support ticket triage & replies, booking audit inspection.

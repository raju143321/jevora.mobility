# JEVORA — Implementation Roadmap

## Phase 1: Architecture & Audit (Current)
- [x] Workspace inspection and tooling audit
- [x] `docs/project-audit.md`
- [x] `docs/implementation-roadmap.md`
- [x] `docs/architecture/high-level-architecture.md`
- [x] `docs/architecture/system-design.md`

## Phase 2: Project Scaffolding & Design System
- [ ] Initialize `package.json`, TypeScript (`tsconfig.json`), Vite, Tailwind CSS, Vitest, ESLint
- [ ] Configure JEVORA brand tokens: Midnight Navy (`#0A1628`), Electric Lime (`#C6F135`), Warm White (`#FAF9F6`)
- [ ] Configure `.env.example` and typed environment validation (`src/config/env.ts`)

## Phase 3: PostgreSQL / Supabase Backend Architecture
- [ ] `0001_initial_schema.sql`: Core tables for roles, service areas, passengers, captains, vehicles, documents, subscriptions, fares, competitor quotes, bookings, offers, status history, payments, receipts, reviews, locations, support & SOS
- [ ] `0002_rls_and_security.sql`: Strict Row-Level Security policies for all 4 roles + active-ride-scoped GPS visibility + storage bucket policies
- [ ] `0003_matching_and_fare_rpc.sql`: Atomic PL/pgSQL functions (`calculate_server_fare`, `create_booking_and_dispatch`, `accept_ride_offer` with `FOR UPDATE`, `transition_booking_status`, `check_captain_eligibility`)
- [ ] `0004_seed_ap_config.sql`: Andhra Pradesh launch service areas (Vijayawada, Visakhapatnam, Guntur, Tirupati, Rajahmundry, Kakinada), configurable fare rules, and configurable subscription plan templates
- [ ] Supabase Edge Functions (`calculate-fare`, `match-booking`, `accept-offer`, `subscription-checkout`, `competitor-benchmark`)

## Phase 4: Shared Domain Engines & Service Adapters
- [ ] `src/core/fareEngine.ts`: Server-mirrored fare calculation, breakdown, legal floor validation, zero-commission invariant
- [ ] `src/core/bookingStateMachine.ts`: Lifecycle transitions, terminal state locks, offer expiry, idempotency, atomic acceptance coordinator
- [ ] `src/core/captainEligibility.ts`: 7-point eligibility validator
- [ ] `src/core/realtimeTracking.ts`: GPS throttling, stale detection, exponential backoff + jitter, subscription lifecycle safety
- [ ] `src/core/routing.ts`: Real road distance/geometry via OSRM & Nominatim (AP bounded), honest unavailable/offline error handling
- [ ] `src/services/`: Supabase data access layer, auth/OTP service, storage upload service, payment adapter interface, push notifications

## Phase 5: Role-Based Frontend Applications
- [ ] **Auth & Role Router:** Mobile OTP auth, role-based redirect, server-verified authorization guards
- [ ] **Passenger App:** Interactive Leaflet map, browser geolocation, saved locations, road route & transparent fare breakdown, booking lifecycle, live assigned-captain tracking, cancel, ride history, digital receipts, payment methods, ratings/reviews, trip sharing, SOS emergency panel, trusted contacts, support
- [ ] **Captain App:** Registration flow, 7-status document verification & resubmission, weekly/monthly subscription checkout & history, 7-gate online eligibility checklist, live ride offers with countdown, atomic accept/reject, ride lifecycle controls (`Arrived`, `Start Ride`, `Complete Ride`), ₹0 commission earnings ledger
- [ ] **Admin Dashboard:** Document & captain review queue, configurable subscription plans, configurable fare rules & logs, competitor benchmark dashboard, AP service area manager
- [ ] **Customer Support Console:** Ticket triage & messaging, SOS incident desk, booking audit & receipt inspection

## Phase 6: Automated Verification & Hardening
- [ ] Concurrency tests for simultaneous captain ride acceptance
- [ ] Fare engine, legal guardrail, and zero-commission unit tests
- [ ] Booking state machine, eligibility gate, and GPS tracking unit tests
- [ ] UI role-routing and component integration tests
- [ ] TypeScript check, ESLint, Vitest full suite, and Vite production build verification

# JEVORA — Project Audit Report

**Audit Date:** 2026-11-28  
**Workspace:** `c:\Users\deran\OneDrive\Desktop\Jevora-lovable`  
**Product:** JEVORA (*PAY FAIR. EARN FULL. RIDE SMART.*)  
**Launch Market:** Andhra Pradesh, India  

---

## 1. Executive Summary

An exhaustive inspection of the workspace `Jevora-lovable` was conducted prior to writing application code.

| Inspection Area | Current State | Notes |
|---|---|---|
| Repository / Source Files | Initialized (JEVORA v1.0.0) | Built React/TS/Tailwind frontend, core engines, Supabase migrations & Edge Functions. |
| Live Supabase Project | Connected (`ivkvtxvwlwpvsuajaliu.supabase.co`) | `.env` configured with URL + anon key. Live REST inspection (`200 OK`) shows empty `public` schema, `0` auth users, `0` storage buckets, `email` auth enabled, and `phone` OTP auth currently disabled (`sms_provider: twilio`). |
| Installed Runtime Tooling | Node.js `v24.21.0`, npm `11.19.0`, Git `2.56.1` | `pnpm` and global `supabase` CLI are not installed on host. |
| Connected Plugins / MCPs | None declared | No connected Supabase or payment MCP accounts found. |
| Existing User Data | `0` Auth users confirmed live | Safe to apply `supabase/migrations/0001`–`0004` (or `supabase/apply_all_migrations.sql`) without affecting existing users. |

---

## 2. Completed vs. Incomplete Features

- **Completed Features:** None (greenfield directory).
- **Incomplete / Missing Features:** Entire platform must be built from scratch across Database/Auth, Server Fare & Matching Engines, Realtime GPS, and the four role-based applications (Passenger, Auto Captain, Administrator, Customer Support).

---

## 3. Architectural, Security & Compliance Risks Identified upfront

Because this is a financial, mobility, and safety-critical platform operating in Andhra Pradesh, the following risks are explicitly addressed in the architecture before implementation:

1. **Client-Side Fare Manipulation Risk:**
   - *Mitigation:* All fare calculations occur server-side (`calculate_server_fare` RPC & `calculate-fare` Edge Function) using real road distance and admin-configured tariff rules. Frontend-submitted fare totals are never trusted.
2. **Double-Booking Race Condition (Concurrent Captain Acceptance):**
   - *Mitigation:* Atomic PostgreSQL transactions using `SELECT ... FOR UPDATE` row locks on `bookings`, `ride_offers` status guards, unique partial index on active ride assignment, and idempotency keys.
3. **Unauthorized Role Escalation:**
   - *Mitigation:* Roles (`passenger`, `captain`, `admin`, `support`) live in a server-controlled `user_roles` table protected by Row-Level Security (RLS). Clients cannot self-assign `admin` or `support` roles.
4. **GPS Privacy & Broadcast Leakage:**
   - *Mitigation:* `captain_locations` RLS restricts reads so passengers can only subscribe to/query their *assigned* captain during an active booking (`ACCEPTED` through `RIDE_STARTED`). Tracking stops on `COMPLETED`, `CANCELLED`, or `EXPIRED`.
5. **Unverified Captains & Expired Subscriptions Receiving Rides:**
   - *Mitigation:* The matching RPC enforces all 7 eligibility checks server-side (approved account, all mandatory documents `APPROVED` and unexpired, approved vehicle, active subscription, online, available, inside active service area).
6. **Fabricated Data / Unauthorized Scraping Risk:**
   - *Mitigation:* No fake maps, GPS positions, captains, or completed rides in production. Competitor benchmarking strictly uses an authorized-API adapter interface and displays `UNAVAILABLE` when no licensed data feed is configured.

---

## 4. Missing External Credentials & Business Inputs

The following external credentials/approvals are not present in the workspace. Clean integration interfaces and configuration placeholders (`.env.example`) will be built so JEVORA runs cleanly and securely once supplied:

| Dependency | Required For | Status & Integration Approach |
|---|---|---|
| **Supabase Project URL, Anon Key & Service Role Key** | Auth (OTP), PostgreSQL DB, Storage, Realtime, Edge Functions | Missing. Full SQL migrations, RLS policies, RPCs, Edge Functions, and typed client adapter will be created. |
| **SMS / OTP Provider (e.g. Twilio / MSG91 / DLT-registered Indian SMS)** | Production mobile OTP authentication in India (TRAI DLT compliant) | Missing. Supabase Phone Auth integration wired; requires DLT template & SMS provider configuration in Supabase Auth. |
| **Payment Gateway (e.g. Razorpay / Cashfree / UPI AutoPay)** | Captain weekly/monthly subscription checkout & optional passenger digital payments | Missing. `PaymentGatewayAdapter` interface + Edge Function webhook signature verification scaffolded. |
| **Licensed Routing / Geocoding Provider** | Production SLA road distance & Andhra Pradesh geocoding | Missing commercial API key. Adapter supports Mapbox/Google/OSRM; defaults to standard OSRM/Nominatim interface with explicit error handling. |
| **Web Push / FCM VAPID Keys** | Background push notifications | Missing. Web Push API / Notification permission service interface implemented. |
| **Authorized Competitor Price Feed API** | Live competitor fare comparison | Missing licensed feed. Optional benchmark module defaults to explicit `UNAVAILABLE` state without scraping. |
| **AP Motor Vehicles Tariff & Subscription Pricing Decisions** | Final legal fare floors & weekly/monthly subscription amounts | Admin-configurable in `fare_configs` and `subscription_plans`; illustrative initial seed values flagged as configurable drafts. |

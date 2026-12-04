# JEVORA — High-Level Architecture

## 1. Product & Business Architecture

JEVORA is a zero-commission urban mobility platform launching in **Andhra Pradesh, India**.

- **Passengers** pay one transparent, automatically calculated fare derived from real road distance, regulated base/per-km tariffs, waiting charges, disclosed tolls, and applicable taxes.
- **Auto Captains** keep **100%** of the agreed ride fare (`platform_commission = ₹0`).
- **JEVORA** generates sustainable revenue exclusively from **admin-configurable weekly and monthly captain subscriptions**.

```
+-----------------------------------------------------------------------------+
|                              CLIENT APPLICATIONS                             |
|  (React 19 + TypeScript + Tailwind CSS + Leaflet Maps + Supabase Realtime)   |
|                                                                             |
|  [ Passenger App ]   [ Auto Captain App ]   [ Admin Console ]   [ Support ] |
+---------+---------------------+--------------------+----------------+-------+
          |                     |                    |                |
          +---------------------+--------------------+----------------+
                                | HTTPS / WSS (JWT + RLS)
                                v
+-----------------------------------------------------------------------------+
|                          SUPABASE PLATFORM LAYER                            |
|                                                                             |
|  +------------------+   +-----------------------+   +--------------------+  |
|  |  Supabase Auth   |   |  Supabase Edge Funcs  |   | Supabase Realtime  |  |
|  |  (Mobile OTP +   |   |  - calculate-fare     |   | - Booking status   |  |
|  |   Staff Auth)    |   |  - match-booking      |   | - Ride offers      |  |
|  +------------------+   |  - accept-offer       |   | - Scoped GPS feed  |  |
|                         |  - subscription-pay   |   +--------------------+  |
|  +------------------+   |  - benchmark-api      |                           |
|  | Supabase Storage |   +-----------+-----------+                           |
|  | (KYC Docs & Veh  |               |                                       |
|  |  Photos - Priv.) |               v                                       |
|  +------------------+   +------------------------------------------------+  |
|                         |           PostgreSQL + PostGIS/PLpgSQL         |  |
|                         |  - Atomic Booking Locking (FOR UPDATE)         |  |
|                         |  - Server Fare & Eligibility Enforcement       |  |
|                         |  - Strict Row-Level Security (4 Roles)         |  |
|                         +------------------------------------------------+  |
+-----------------------------------------------------------------------------+
          |                                   |
          v                                   v
+------------------------+       +----------------------------------+
| External Adapters      |       | Optional Competitor Intelligence |
| - Road Routing (OSRM/  |       | - Authorized/Licensed APIs ONLY  |
|   Commercial Maps)     |       | - Explicit UNAVAILABLE fallback  |
| - Payment Gateway      |       +----------------------------------+
| - DLT SMS / Web Push   |
+------------------------+
```

---

## 2. Role Boundaries & Access Control

Every authenticated user is linked to `auth.users` and assigned an authoritative role in `public.user_roles`:

1. **`passenger`**: Book rides, view transparent fares, track *only* their assigned captain during active rides, manage saved places/trusted contacts, rate captains, trigger SOS, file support tickets.
2. **`captain`**: Submit KYC & vehicle documents, purchase weekly/monthly subscriptions, toggle online/offline (only when all 7 eligibility criteria pass), receive/accept/reject ride offers, progress ride lifecycle, stream throttled GPS coordinates, view ₹0-commission earnings.
3. **`admin`**: Review and approve/reject/request resubmission of captain documents & vehicles, configure subscription plan pricing, configure fare parameters & legal guardrails, manage AP service areas, review fare calculation logs and competitor benchmarks.
4. **`support`**: View and respond to passenger/captain support tickets, manage active SOS emergency incidents, inspect booking audit histories and receipts without altering pricing/subscription configurations.

---

## 3. Core Invariants

1. **Zero Per-Ride Commission:** `captain_payout_paise = total_fare_paise` and `platform_commission_paise = 0` on every ride.
2. **Server-Side Authority:** Fare calculation, captain eligibility, booking state transitions, and offer assignment execute atomically inside PostgreSQL/Edge Functions.
3. **No Fabricated Production Data:** No synthetic captains, fake GPS positions, hardcoded road distances, or scraped competitor fares in production.
4. **Scoped Real-Time Privacy:** Location streams are authenticated, throttled, and readable only by the matched passenger for the duration of an active ride (`ACCEPTED` to `RIDE_STARTED`).

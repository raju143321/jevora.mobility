# JEVORA — System Design Specification

## 1. PostgreSQL Database Schema & Entity Model

All monetary values are stored as **integer paise** (`BIGINT` / `INTEGER`, where `₹1 = 100 paise`) to prevent floating-point rounding discrepancies, while UI layers format to INR (`₹`).

### 1.1 Identity & Authorization
- `profiles` (`id UUID PK -> auth.users`, `full_name`, `phone`, `email`, `avatar_url`, `created_at`, `updated_at`)
- `user_roles` (`user_id UUID PK -> auth.users`, `role user_role_enum`, `assigned_by`, `created_at`) — RLS prevents users from modifying their own role.

### 1.2 Service Coverage (Andhra Pradesh)
- `service_areas` (`id`, `name`, `city`, `state`, `center_lat`, `center_lng`, `radius_km`, `is_active`, `min_legal_base_fare_paise`, `min_legal_per_km_paise`)

### 1.3 Passenger Entities
- `saved_locations` (`id`, `passenger_id`, `label`, `address`, `lat`, `lng`, `place_type`)
- `trusted_contacts` (`id`, `passenger_id`, `name`, `phone`, `relationship`, `notify_on_sos`)

### 1.4 Captain, Vehicle & Document Verification
- `captains` (`id -> auth.users`, `address`, `service_area_id`, `account_status`, `is_online`, `is_available`, `current_lat`, `current_lng`, `last_location_at`, `rating_avg`, `total_rides`)
- `vehicles` (`id`, `captain_id`, `category`, `make_model`, `registration_number UNIQUE`, `color`, `seating_capacity`, `photo_urls JSONB`, `approval_status`, `rejection_reason`)
- `captain_documents` (`id`, `captain_id`, `doc_type`, `document_number`, `file_path`, `status`, `rejection_reason`, `expires_at`, `reviewed_by`, `reviewed_at`)
  - `doc_type`: `DRIVING_LICENCE`, `RC`, `INSURANCE`, `PUC`, `PERMIT`, `FITNESS_CERTIFICATE`, `OTHER`
  - `status`: `NOT_SUBMITTED`, `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `EXPIRED`, `RESUBMISSION_REQUIRED`

### 1.5 Subscriptions (Revenue Model)
- `subscription_plans` (`id`, `name`, `billing_cycle` [`WEEKLY` | `MONTHLY`], `duration_days`, `price_paise`, `currency`, `is_active`, `description`, `updated_by`)
- `captain_subscriptions` (`id`, `captain_id`, `plan_id`, `status` [`PENDING` | `ACTIVE` | `EXPIRED` | `CANCELLED`], `starts_at`, `ends_at`, `auto_renew`, `created_at`)
- `subscription_payments` (`id`, `captain_id`, `subscription_id`, `plan_id`, `amount_paise`, `provider`, `provider_order_id`, `provider_payment_id`, `status`, `paid_at`)

### 1.6 Fare Engine & Competitor Intelligence
- `fare_configs` (`id`, `service_area_id`, `vehicle_category`, `base_fare_paise`, `base_distance_m`, `per_km_paise`, `waiting_charge_per_min_paise`, `free_waiting_mins`, `tax_rate_bps`, `legal_min_fare_paise`, `surge_enabled`, `surge_multiplier_bps`, `is_active`)
- `fare_estimates` (`id`, `passenger_id`, `service_area_id`, `fare_config_id`, `pickup_lat`, `pickup_lng`, `dropoff_lat`, `dropoff_lng`, `road_distance_m`, `estimated_duration_s`, `waiting_mins`, `tolls_paise`, `base_fare_paise`, `distance_fare_paise`, `waiting_fare_paise`, `tax_paise`, `surge_paise`, `total_fare_paise`, `captain_payout_paise`, `platform_commission_paise`, `route_source`, `expires_at`)
- `fare_calculation_logs` (`id`, `fare_estimate_id`, `inputs JSONB`, `outputs JSONB`, `guardrail_notes`, `created_at`)
- `competitor_quotes` (`id`, `fare_estimate_id`, `provider_name`, `source_type` [`AUTHORIZED_API` | `LICENSED_FEED` | `UNAVAILABLE`], `quoted_fare_paise`, `status`, `notes`, `fetched_at`)

### 1.7 Booking & Matching State Machine
Allowed transitions enforced by database RPC `transition_booking_status`:

```
SEARCHING ──▶ REQUESTED ──▶ ACCEPTED ──▶ CAPTAIN_ARRIVING ──▶ ARRIVED ──▶ RIDE_STARTED ──▶ COMPLETED
    │             │            │               │                 │
    ▼             ▼            ▼               ▼                 ▼
CANCELLED / EXPIRED       CANCELLED       CANCELLED         CANCELLED
```

- `bookings` (`id`, `passenger_id`, `captain_id`, `fare_estimate_id`, `service_area_id`, `status`, `pickup_address`, `pickup_lat`, `pickup_lng`, `dropoff_address`, `dropoff_lat`, `dropoff_lng`, `road_distance_m`, `estimated_duration_s`, `agreed_fare_paise`, `captain_payout_paise`, `platform_commission_paise` CHECK `= 0`, `payment_method`, `cancellation_reason`, `cancelled_by`, `idempotency_key UNIQUE`, `otp_code`, `created_at`, `accepted_at`, `started_at`, `completed_at`)
- `ride_offers` (`id`, `booking_id`, `captain_id`, `captain_to_pickup_m`, `status` [`PENDING` | `ACCEPTED` | `REJECTED` | `EXPIRED` | `WITHDRAWN`], `expires_at`, `responded_at`, `idempotency_key`)
- `ride_status_history` (`id`, `booking_id`, `from_status`, `to_status`, `changed_by`, `metadata JSONB`, `created_at`)

### 1.8 Concurrency Control for Simultaneous Captain Acceptance
When two captains attempt to accept offers for the same booking concurrently:
1. `accept_ride_offer(p_offer_id, p_captain_id, p_idempotency_key)` acquires a row-level lock on the target `bookings` row via `SELECT * FROM bookings WHERE id = v_booking_id FOR UPDATE`.
2. If the same `p_idempotency_key` was already processed for this offer/captain, it returns the prior result idempotently.
3. The first transaction checks `bookings.status IN ('SEARCHING', 'REQUESTED') AND bookings.captain_id IS NULL` and `ride_offers.expires_at > NOW()`, atomically sets `bookings.captain_id = p_captain_id`, `bookings.status = 'ACCEPTED'`, updates the winning offer to `ACCEPTED`, expires/withdraws all competing `PENDING` offers for that `booking_id`, sets `captains.is_available = FALSE`, and appends `ride_status_history`.
4. The second transaction blocks on `FOR UPDATE` until the first commits, then observes `bookings.captain_id IS NOT NULL` / `status = 'ACCEPTED'` and immediately fails cleanly with `BOOKING_ALREADY_ASSIGNED`.

---

## 2. Real-Time GPS & Channel Isolation

- **Write Path:** Only authenticated, eligible captains with an active ride (`ACCEPTED`, `CAPTAIN_ARRIVING`, `ARRIVED`, `RIDE_STARTED`) or online availability can upsert `captain_locations` (`captain_id PK`, `booking_id`, `lat`, `lng`, `heading`, `speed_mps`, `accuracy_m`, `recorded_at`). Client publishers throttle updates (minimum 3 seconds or 15 metres displacement).
- **Read Path (RLS):**
  - Captain can read their own row.
  - Admin/Support can read for operational/SOS support.
  - Passenger can read **only** rows where `EXISTS (SELECT 1 FROM bookings b WHERE b.id = captain_locations.booking_id AND b.passenger_id = auth.uid() AND b.captain_id = captain_locations.captain_id AND b.status IN ('ACCEPTED','CAPTAIN_ARRIVING','ARRIVED','RIDE_STARTED'))`.
- **Resilience:**
  - Client Realtime manager enforces single channel per active booking (preventing duplicate subscriptions), unsubscribes on component unmount and immediately when status enters `COMPLETED`, `CANCELLED`, or `EXPIRED`.
  - Stale GPS threshold (> 30s old) surfaces an explicit stale-signal badge rather than pretending live movement.
  - Reconnect uses bounded exponential backoff with full jitter (`min(cap, base * 2^attempt) * random(0.5, 1.0)`).

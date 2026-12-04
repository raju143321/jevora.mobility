import { formatINR, type ServiceArea, type SubscriptionPlan, type UserRole } from '../types/domain';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: 'LIVE_AI' | 'JEVORA_COPILOT';
  timestamp: string;
}

export interface AiContextSnapshot {
  role: UserRole;
  serviceAreas: ServiceArea[];
  plans: SubscriptionPlan[];
  activeBookingStatus?: string | null;
  activeBookingOtp?: string | null;
}

export function getRoleQuickPrompts(role: UserRole): string[] {
  switch (role) {
    case 'captain':
      return [
        'Why can’t I go online yet?',
        'How do Captain subscriptions & ₹0 commission work?',
        'Which KYC documents are required?',
        'How does the 4-digit ride start OTP work?',
      ];
    case 'admin':
      return [
        'How are AP minimum legal fares enforced?',
        'How do I review captain documents?',
        'Why does competitor benchmark show UNAVAILABLE?',
      ];
    case 'support':
      return [
        'How do I triage an active Emergency SOS?',
        'How do I verify a digital receipt & ₹0 fee?',
        'What are valid booking cancellation rules?',
      ];
    default:
      return [
        'Which Andhra Pradesh cities are supported?',
        'How is my ride fare calculated?',
        'How do I use Emergency SOS & trip sharing?',
        'How does ₹0 commission help Auto Captains?',
      ];
  }
}

/**
 * Deterministic, ground-truth JEVORA Domain Copilot.
 * Never fabricates live captains, GPS coordinates, or competitor quotes.
 */
export function generateDeterministicReply(query: string, ctx: AiContextSnapshot): string {
  const q = query.toLowerCase();

  if (q.includes('city') || q.includes('cities') || q.includes('where') || q.includes('area') || q.includes('andhra')) {
    if (ctx.serviceAreas.length > 0) {
      const list = ctx.serviceAreas
        .filter((a) => a.isActive)
        .map((a) => `${a.city} (${a.radiusKm} km radius)`)
        .join(', ');
      return `JEVORA currently operates in ${ctx.serviceAreas.length} active Andhra Pradesh zones: ${list}. Both pickup and drop-off must fall within an active zone.`;
    }
    return 'JEVORA launches across Vijayawada, Visakhapatnam, Guntur, Tirupati, Rajahmundry, and Kakinada in Andhra Pradesh.';
  }

  if (q.includes('commission') || q.includes('earn') || q.includes('subscription') || q.includes('pass') || q.includes('plan')) {
    const planSummary =
      ctx.plans.length > 0
        ? ctx.plans
            .filter((p) => p.isActive)
            .map((p) => `${p.name} (${p.billingCycle}: ${formatINR(p.pricePaise)} / ${p.durationDays} days)`)
            .join('; ')
        : 'Admin-configurable Weekly and Monthly Captain Passes';
    return `JEVORA charges ₹0 per-ride commission—Auto Captains keep 100% of every agreed fare. Platform operations are funded solely by Captain subscription passes (${planSummary}).`;
  }

  if (q.includes('fare') || q.includes('price') || q.includes('calculate') || q.includes('charge') || q.includes('tax')) {
    return 'Every JEVORA fare is calculated server-side using actual OSRM road distance (never straight-line distance), base fare, per-km rate, waiting charges after free minutes, disclosed tolls, taxes, and Andhra Pradesh legal minimum fare guardrails. Frontend-submitted totals are never trusted.';
  }

  if (q.includes('online') || q.includes('eligib') || q.includes('document') || q.includes('kyc')) {
    return 'To go online and receive ride offers, all 7 checks must pass: (1) Account APPROVED, (2) All 6 required documents (Driving Licence, RC, Insurance, PUC, Permit, Fitness Certificate) APPROVED & unexpired, (3) Approved Auto vehicle, (4) Active Weekly/Monthly subscription, (5) Online toggle ON, (6) Not on another trip, and (7) GPS inside your AP service area.';
  }

  if (q.includes('otp') || q.includes('start')) {
    if (ctx.activeBookingOtp && ctx.role === 'passenger') {
      return `Share your 4-digit Start OTP (${ctx.activeBookingOtp}) with your assigned Auto Captain only after you board the auto. The server blocks RIDE_STARTED without a valid OTP.`;
    }
    return 'Passengers receive a 4-digit Start OTP upon booking. The Auto Captain enters this OTP at pickup (status ARRIVED → RIDE_STARTED) to verify boarding.';
  }

  if (q.includes('sos') || q.includes('emergency') || q.includes('safety') || q.includes('share') || q.includes('contact')) {
    return 'In the Safety & SOS tab you can add Trusted Contacts, copy a Live Trip Share link during an active ride, dial 112, or trigger JEVORA SOS—which immediately logs a priority incident in Customer Support with your booking and latest coordinates.';
  }

  if (q.includes('competitor') || q.includes('benchmark') || q.includes('unavailable')) {
    return 'JEVORA never scrapes private apps or invents competitor prices. Until an authorized/licensed competitor API feed is configured in Edge Function secrets, the benchmark module transparently reports UNAVAILABLE and calculates JEVORA fares independently.';
  }

  if (q.includes('receipt') || q.includes('history') || q.includes('cancel')) {
    return 'Completed rides automatically generate a tamper-proof digital receipt showing the exact fare breakdown, 100% Captain payout, and ₹0 JEVORA fee. Passengers or Captains can cancel prior to RIDE_STARTED from the active trip card.';
  }

  if (ctx.activeBookingStatus) {
    return `Your current booking status is ${ctx.activeBookingStatus}. Ask me about fares, Start OTP, live tracking privacy, cancellations, or Emergency SOS—or click "Escalate to Support" below to create a ticket.`;
  }

  return 'I am JEVORA Assist. Ask me about Andhra Pradesh launch cities, server-calculated road fares, ₹0 Captain commission, the 7-gate KYC checklist, subscriptions, ride OTP, or Emergency SOS.';
}

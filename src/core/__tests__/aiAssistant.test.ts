import { describe, expect, it } from 'vitest';
import { generateDeterministicReply, getRoleQuickPrompts } from '../aiAssistant';
import type { ServiceArea, SubscriptionPlan } from '../../types/domain';

const sampleAreas: ServiceArea[] = [
  {
    id: 'a1',
    name: 'Vijayawada Metro Zone',
    city: 'Vijayawada',
    state: 'Andhra Pradesh',
    centerLat: 16.5062,
    centerLng: 80.648,
    radiusKm: 22,
    minLegalBaseFarePaise: 3000,
    minLegalPerKmPaise: 1400,
    isActive: true,
  },
];

const samplePlans: SubscriptionPlan[] = [
  {
    id: 'p1',
    code: 'CAPTAIN_WEEKLY_DRAFT',
    name: 'Weekly Captain Pass',
    billingCycle: 'WEEKLY',
    durationDays: 7,
    pricePaise: 19900,
    currency: 'INR',
    description: '7-day pass',
    isActive: true,
    isConfigurableDraft: true,
  },
];

describe('JEVORA AI Assistant Copilot', () => {
  it('provides role-tailored quick prompts for every portal role', () => {
    expect(getRoleQuickPrompts('passenger').length).toBeGreaterThan(2);
    expect(getRoleQuickPrompts('captain').some((p) => p.toLowerCase().includes('online'))).toBe(true);
    expect(getRoleQuickPrompts('admin').some((p) => p.toLowerCase().includes('legal'))).toBe(true);
    expect(getRoleQuickPrompts('support').some((p) => p.toLowerCase().includes('sos'))).toBe(true);
  });

  it('answers using grounded AP service areas, ₹0 commission, and 7-gate rules', () => {
    const cityReply = generateDeterministicReply('Which cities in Andhra Pradesh?', {
      role: 'passenger',
      serviceAreas: sampleAreas,
      plans: samplePlans,
    });
    expect(cityReply).toContain('Vijayawada');

    const commReply = generateDeterministicReply('How does commission work?', {
      role: 'captain',
      serviceAreas: sampleAreas,
      plans: samplePlans,
    });
    expect(commReply).toContain('₹0 per-ride commission');
    expect(commReply).toContain('Weekly Captain Pass');

    const gateReply = generateDeterministicReply('Why cant I go online?', {
      role: 'captain',
      serviceAreas: sampleAreas,
      plans: samplePlans,
    });
    expect(gateReply).toContain('all 7 checks');
  });
});

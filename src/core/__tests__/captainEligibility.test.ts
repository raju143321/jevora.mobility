import { describe, expect, it } from 'vitest';
import { evaluateCaptainEligibility } from '../captainEligibility';
import { REQUIRED_CAPTAIN_DOCUMENTS, type CaptainDocumentRecord, type ServiceArea } from '../../types/domain';

const area: ServiceArea = {
  id: 'area-vja',
  name: 'Vijayawada Metro Zone',
  city: 'Vijayawada',
  state: 'Andhra Pradesh',
  centerLat: 16.5062,
  centerLng: 80.648,
  radiusKm: 22,
  minLegalBaseFarePaise: 3000,
  minLegalPerKmPaise: 1400,
  isActive: true,
};

const validDocs: CaptainDocumentRecord[] = REQUIRED_CAPTAIN_DOCUMENTS.map((docType, i) => ({
  id: `doc-${i}`,
  captainId: 'cap-1',
  docType,
  documentNumber: `AP-DOC-${i}`,
  status: 'APPROVED',
  expiresAt: '2028-01-01',
}));

const activeSub = {
  id: 'sub-1',
  captainId: 'cap-1',
  planId: 'plan-weekly',
  status: 'ACTIVE' as const,
  startsAt: '2026-11-25T00:00:00Z',
  endsAt: '2026-12-02T00:00:00Z',
  autoRenew: false,
};

describe('7-Point Captain Dispatch Eligibility Gate', () => {
  const now = new Date('2026-11-28T12:00:00Z');

  it('approves captain only when all 7 conditions pass', () => {
    const res = evaluateCaptainEligibility({
      accountStatus: 'APPROVED',
      documents: validDocs,
      hasApprovedVehicle: true,
      subscriptions: [activeSub],
      isOnline: true,
      isAvailable: true,
      serviceArea: area,
      currentLocation: { lat: 16.51, lng: 80.65 },
      now,
    });
    expect(res.eligible).toBe(true);
    expect(res.reasons).toHaveLength(0);
  });

  it('blocks captain if any document is unapproved or expired, subscription is expired, or outside service area', () => {
    const expiredDocs = validDocs.map((d) =>
      d.docType === 'INSURANCE' ? { ...d, expiresAt: '2026-01-01' } : d
    );
    const res = evaluateCaptainEligibility({
      accountStatus: 'APPROVED',
      documents: expiredDocs,
      hasApprovedVehicle: true,
      subscriptions: [{ ...activeSub, endsAt: '2026-11-27T00:00:00Z' }],
      isOnline: true,
      isAvailable: true,
      serviceArea: area,
      currentLocation: { lat: 17.6868, lng: 83.2185 }, // Outside Vijayawada
      now,
    });
    expect(res.eligible).toBe(false);
    expect(res.checks.documentsValid).toBe(false);
    expect(res.checks.subscriptionActive).toBe(false);
    expect(res.checks.withinServiceArea).toBe(false);
  });
});

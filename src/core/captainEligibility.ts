import {
  REQUIRED_CAPTAIN_DOCUMENTS,
  type CaptainAccountStatus,
  type CaptainDocumentRecord,
  type CaptainSubscription,
  type LatLng,
  type ServiceArea,
} from '../types/domain';
import { isWithinServiceArea } from './fareEngine';

export interface CaptainEligibilityInput {
  accountStatus: CaptainAccountStatus;
  documents: CaptainDocumentRecord[];
  hasApprovedVehicle: boolean;
  subscriptions: CaptainSubscription[];
  isOnline: boolean;
  isAvailable: boolean;
  serviceArea: ServiceArea | null;
  currentLocation: LatLng | null;
  now?: Date;
  requireOnline?: boolean;
}

export interface CaptainEligibilityResult {
  eligible: boolean;
  reasons: string[];
  checks: {
    accountApproved: boolean;
    documentsValid: boolean;
    vehicleApproved: boolean;
    subscriptionActive: boolean;
    online: boolean;
    available: boolean;
    withinServiceArea: boolean;
  };
}

/**
 * Enforces all 7 mandatory criteria before a captain can go online or receive ride offers:
 * 1. Account is approved
 * 2. All required legal documents are APPROVED and unexpired
 * 3. Vehicle is approved
 * 4. Subscription (Weekly or Monthly) is active
 * 5. Captain is online (when requireOnline is true)
 * 6. Captain is available (not on an active trip)
 * 7. Captain is within an active supported Andhra Pradesh service area
 */
export function evaluateCaptainEligibility(input: CaptainEligibilityInput): CaptainEligibilityResult {
  const now = input.now ?? new Date();
  const requireOnline = input.requireOnline ?? true;
  const reasons: string[] = [];

  const accountApproved = input.accountStatus === 'APPROVED';
  if (!accountApproved) {
    reasons.push('Account pending admin approval or suspended.');
  }

  let documentsValid = true;
  for (const docType of REQUIRED_CAPTAIN_DOCUMENTS) {
    const doc = input.documents.find((d) => d.docType === docType);
    if (!doc || doc.status !== 'APPROVED') {
      documentsValid = false;
      reasons.push(`Required document ${docType} is not approved.`);
      continue;
    }
    if (doc.expiresAt) {
      const exp = new Date(doc.expiresAt);
      if (exp.getTime() <= now.getTime()) {
        documentsValid = false;
        reasons.push(`Document ${docType} has expired.`);
      }
    }
  }

  const vehicleApproved = input.hasApprovedVehicle;
  if (!vehicleApproved) {
    reasons.push('No approved vehicle on file.');
  }

  const subscriptionActive = input.subscriptions.some((sub) => {
    if (sub.status !== 'ACTIVE' || !sub.startsAt || !sub.endsAt) return false;
    const startMs = new Date(sub.startsAt).getTime();
    const endMs = new Date(sub.endsAt).getTime();
    return startMs <= now.getTime() && endMs > now.getTime();
  });
  if (!subscriptionActive) {
    reasons.push('Active weekly or monthly captain subscription required.');
  }

  const online = requireOnline ? input.isOnline : true;
  if (!online) {
    reasons.push('Captain is offline.');
  }

  const available = input.isAvailable;
  if (!available) {
    reasons.push('Captain is currently engaged on another trip.');
  }

  let withinServiceArea = false;
  if (!input.serviceArea || !input.serviceArea.isActive) {
    reasons.push('Assigned service area is missing or inactive.');
  } else if (!input.currentLocation) {
    reasons.push('Live GPS location within service area is required.');
  } else {
    withinServiceArea = isWithinServiceArea(input.currentLocation, input.serviceArea);
    if (!withinServiceArea) {
      reasons.push(`Outside active service coverage (${input.serviceArea.city}).`);
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    checks: {
      accountApproved,
      documentsValid,
      vehicleApproved,
      subscriptionActive,
      online,
      available,
      withinServiceArea,
    },
  };
}

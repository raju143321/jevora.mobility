import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CheckCircle,
  CreditCard,
  FileCheck,
  MapPin,
  Sliders,
  XCircle,
} from 'lucide-react';
import { AppShell, type NavTab } from '../components/AppShell';
import { getSupabaseClient } from '../lib/supabase';
import { jevoraApi } from '../services/jevoraApi';
import {
  formatINR,
  type CaptainAccountStatus,
  type CaptainDocumentRecord,
  type DocumentStatus,
  type FareConfig,
  type ServiceArea,
  type SubscriptionPlan,
} from '../types/domain';

interface PendingCaptainRow {
  id: string;
  accountStatus: CaptainAccountStatus;
  drivingLicenceNumber: string;
  address: string;
  documents: CaptainDocumentRecord[];
}

interface FareLogRow {
  id: string;
  fare_estimate_id: string;
  guardrail_notes: string;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  created_at: string;
}

interface CompetitorQuoteRow {
  id: string;
  provider_name: string;
  source_type: string;
  quoted_fare_paise: number | null;
  jevora_fare_paise: number;
  status: string;
  notes: string | null;
  fetched_at: string;
}

export function AdminPortal() {
  const [activeTab, setActiveTab] = useState('verification');
  const [captains, setCaptains] = useState<PendingCaptainRow[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [fareConfigs, setFareConfigs] = useState<FareConfig[]>([]);
  const [serviceAreas, setServiceAreas] = useState<ServiceArea[]>([]);
  const [fareLogs, setFareLogs] = useState<FareLogRow[]>([]);
  const [quotes, setQuotes] = useState<CompetitorQuoteRow[]>([]);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    try {
      const [caps, subPlans, fares, areas, logsRes, quotesRes] = await Promise.all([
        jevoraApi.adminListPendingCaptains(),
        jevoraApi.listSubscriptionPlans(),
        jevoraApi.adminListFareConfigs(),
        jevoraApi.listServiceAreas(),
        supabase.from('fare_calculation_logs').select('*').order('created_at', { ascending: false }).limit(25),
        supabase.from('competitor_quotes').select('*').order('fetched_at', { ascending: false }).limit(25),
      ]);
      setCaptains(caps);
      setPlans(subPlans);
      setFareConfigs(fares);
      setServiceAreas(areas);
      setFareLogs((logsRes.data as FareLogRow[]) ?? []);
      setQuotes((quotesRes.data as CompetitorQuoteRow[]) ?? []);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const reviewDoc = async (docId: string, status: DocumentStatus) => {
    setError(null);
    try {
      const reason = rejectionReasons[docId]?.trim();
      if ((status === 'REJECTED' || status === 'RESUBMISSION_REQUIRED') && !reason) {
        setError('Please enter a rejection/resubmission reason before rejecting.');
        return;
      }
      await jevoraApi.adminReviewDocument({
        documentId: docId,
        status,
        rejectionReason: reason,
      });
      setNotice(`Document marked ${status}.`);
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const tabs: NavTab[] = [
    { id: 'verification', label: 'Captain & KYC Review', icon: <FileCheck className="h-4 w-4" /> },
    { id: 'plans', label: 'Subscription Pricing', icon: <CreditCard className="h-4 w-4" /> },
    { id: 'fares', label: 'Fare Engine & Logs', icon: <Sliders className="h-4 w-4" /> },
    { id: 'benchmark', label: 'Competitor Benchmark', icon: <BarChart3 className="h-4 w-4" /> },
  ];

  return (
    <AppShell tabs={tabs} activeTab={activeTab} onSelectTab={setActiveTab} badgeText="Admin Authority">
      {error && <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900">{error}</div>}
      {notice && <div className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">{notice}</div>}

      {activeTab === 'verification' && (
        <div className="space-y-4">
          <h2 className="font-display text-xl font-bold">Captain & Legal Document Verification Queue</h2>
          {captains.length === 0 ? (
            <div className="jevora-card p-6 text-xs text-navy-700">No captain registrations awaiting review.</div>
          ) : (
            captains.map((cap) => (
              <div key={cap.id} className="jevora-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs text-navy-700">Captain ID: {cap.id}</div>
                    <div className="font-bold text-sm">
                      DL: {cap.drivingLicenceNumber || 'Not entered'} · Status: {cap.accountStatus}
                    </div>
                    <div className="text-xs text-navy-700">{cap.address || 'No address provided'}</div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void jevoraApi.adminUpdateCaptainStatus(cap.id, 'APPROVED').then(loadAll)}
                      className="jevora-btn-primary py-2 px-3.5 text-xs"
                    >
                      <CheckCircle className="h-3.5 w-3.5" />
                      Approve Captain
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void jevoraApi.adminUpdateCaptainStatus(cap.id, 'SUSPENDED', 'Admin suspension').then(loadAll)
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Suspend
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {cap.documents.map((doc) => (
                    <div key={doc.id} className="rounded-xl border border-warm-200 bg-warm-50 p-3 text-xs space-y-2">
                      <div className="flex justify-between font-bold">
                        <span>{doc.docType}</span>
                        <span>{doc.status}</span>
                      </div>
                      <div>Doc No: {doc.documentNumber || '—'} · Exp: {doc.expiresAt || '—'}</div>
                      <input
                        type="text"
                        className="jevora-input py-1 text-xs"
                        placeholder="Rejection / resubmission reason..."
                        value={rejectionReasons[doc.id] ?? ''}
                        onChange={(e) => setRejectionReasons((prev) => ({ ...prev, [doc.id]: e.target.value }))}
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => void reviewDoc(doc.id, 'APPROVED')}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void reviewDoc(doc.id, 'RESUBMISSION_REQUIRED')}
                          className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          Request Resubmit
                        </button>
                        <button
                          type="button"
                          onClick={() => void reviewDoc(doc.id, 'REJECTED')}
                          className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'plans' && (
        <div className="jevora-card p-6 space-y-4">
          <h2 className="font-display text-xl font-bold">Configurable Captain Subscription Pricing</h2>
          <p className="text-xs text-navy-700">
            Adjust Weekly and Monthly subscription fees below. Changes take effect immediately for new checkouts.
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {plans.map((p) => (
              <PlanEditorCard
                key={p.id}
                plan={p}
                onSave={async (pricePaise, isActive) => {
                  await jevoraApi.adminUpdateSubscriptionPlan(p.id, pricePaise, isActive);
                  setNotice(`Updated ${p.name} pricing.`);
                  await loadAll();
                }}
              />
            ))}
          </div>
        </div>
      )}

      {activeTab === 'fares' && (
        <div className="space-y-6">
          <div className="jevora-card p-6 space-y-4">
            <h2 className="font-display text-xl font-bold">Andhra Pradesh Fare Configurations</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {fareConfigs.map((cfg) => {
                const area = serviceAreas.find((a) => a.id === cfg.serviceAreaId);
                return (
                  <FareConfigEditor
                    key={cfg.id}
                    config={cfg}
                    cityLabel={area?.city ?? cfg.serviceAreaId}
                    onSave={async (patch) => {
                      await jevoraApi.adminUpdateFareConfig(cfg.id, patch);
                      setNotice(`Updated fare configuration for ${area?.city ?? 'city'}.`);
                      await loadAll();
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div className="jevora-card p-6 space-y-3">
            <h3 className="font-display text-lg font-bold">Recent Server Fare Calculation Logs</h3>
            {fareLogs.length === 0 ? (
              <p className="text-xs text-navy-700">No fare calculation logs yet.</p>
            ) : (
              <div className="space-y-2">
                {fareLogs.map((l) => (
                  <div key={l.id} className="rounded-xl border border-warm-200 p-3 text-xs flex flex-wrap justify-between gap-2">
                    <div>
                      <strong>{l.guardrail_notes}</strong> · Distance:{' '}
                      {String(l.inputs.road_distance_m ?? '—')} m
                    </div>
                    <div className="font-mono font-bold">
                      Total: {formatINR(Number(l.outputs.total_fare_paise ?? 0))} (Fee: ₹0)
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'benchmark' && (
        <div className="space-y-6">
          <div className="jevora-card p-6 space-y-3">
            <h2 className="font-display text-xl font-bold">Competitor Price Intelligence Dashboard</h2>
            <p className="text-xs text-navy-700">
              Uses strictly authorized APIs or licensed feeds. Scraping private apps or fabricating competitor quotes is disabled.
            </p>
            {quotes.length === 0 ? (
              <div className="rounded-xl bg-warm-50 p-4 text-xs text-navy-700">
                No benchmark records yet. Live competitor comparisons appear here when an authorized API is configured,
                otherwise logged explicitly as <code>UNAVAILABLE</code>.
              </div>
            ) : (
              <div className="space-y-2">
                {quotes.map((q) => (
                  <div key={q.id} className="rounded-xl border border-warm-200 p-3 text-xs flex flex-wrap justify-between gap-2">
                    <div>
                      <strong>{q.provider_name}</strong> ({q.source_type}) — {q.notes || q.status}
                    </div>
                    <div className="font-mono">
                      JEVORA: {formatINR(q.jevora_fare_paise)} · Benchmark:{' '}
                      {q.quoted_fare_paise !== null ? formatINR(q.quoted_fare_paise) : 'UNAVAILABLE'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="jevora-card p-6 space-y-3">
            <h3 className="font-display text-lg font-bold flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              Active AP Launch Service Areas
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {serviceAreas.map((sa) => (
                <div key={sa.id} className="rounded-xl border border-warm-200 p-3 text-xs">
                  <div className="font-bold">{sa.city}</div>
                  <div className="text-navy-700">{sa.name} · {sa.radiusKm} km radius</div>
                  <div className="text-[11px] text-emerald-800 mt-1">
                    Min Legal Base: {formatINR(sa.minLegalBaseFarePaise)} · Min/km: {formatINR(sa.minLegalPerKmPaise)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function PlanEditorCard({
  plan,
  onSave,
}: {
  plan: SubscriptionPlan;
  onSave: (pricePaise: number, isActive: boolean) => Promise<void>;
}) {
  const [rupees, setRupees] = useState(String(plan.pricePaise / 100));
  const [active, setActive] = useState(plan.isActive);
  return (
    <div className="rounded-2xl border border-warm-200 bg-warm-50 p-4 space-y-3 text-xs">
      <div className="font-display text-base font-bold">{plan.name} ({plan.billingCycle})</div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block font-semibold mb-1">Price (₹ INR)</label>
          <input type="number" className="jevora-input text-xs" value={rupees} onChange={(e) => setRupees(e.target.value)} />
        </div>
        <div className="flex items-end pb-2">
          <label className="inline-flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Active Plan
          </label>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void onSave(Math.round(Number(rupees) * 100), active)}
        className="jevora-btn-navy py-2 text-xs"
      >
        Save Plan Pricing
      </button>
    </div>
  );
}

function FareConfigEditor({
  config,
  cityLabel,
  onSave,
}: {
  config: FareConfig;
  cityLabel: string;
  onSave: (patch: Record<string, number | boolean>) => Promise<void>;
}) {
  const [baseRupees, setBaseRupees] = useState(String(config.baseFarePaise / 100));
  const [perKmRupees, setPerKmRupees] = useState(String(config.perKmPaise / 100));
  const [legalMinRupees, setLegalMinRupees] = useState(String(config.legalMinFarePaise / 100));
  const [surgeEnabled, setSurgeEnabled] = useState(config.surgeEnabled);

  return (
    <div className="rounded-2xl border border-warm-200 bg-warm-50 p-4 space-y-3 text-xs">
      <div className="font-display text-base font-bold">{cityLabel} (AUTO)</div>
      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="block font-semibold mb-1">Base (₹)</label>
          <input type="number" className="jevora-input text-xs" value={baseRupees} onChange={(e) => setBaseRupees(e.target.value)} />
        </div>
        <div>
          <label className="block font-semibold mb-1">Per km (₹)</label>
          <input type="number" className="jevora-input text-xs" value={perKmRupees} onChange={(e) => setPerKmRupees(e.target.value)} />
        </div>
        <div>
          <label className="block font-semibold mb-1">Legal Min (₹)</label>
          <input type="number" className="jevora-input text-xs" value={legalMinRupees} onChange={(e) => setLegalMinRupees(e.target.value)} />
        </div>
      </div>
      <label className="inline-flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={surgeEnabled} onChange={(e) => setSurgeEnabled(e.target.checked)} />
        Enable Disclosed Surge Multiplier
      </label>
      <div>
        <button
          type="button"
          onClick={() =>
            void onSave({
              base_fare_paise: Math.round(Number(baseRupees) * 100),
              per_km_paise: Math.round(Number(perKmRupees) * 100),
              legal_min_fare_paise: Math.round(Number(legalMinRupees) * 100),
              surge_enabled: surgeEnabled,
            })
          }
          className="jevora-btn-navy py-2 text-xs"
        >
          Update Tariff
        </button>
      </div>
    </div>
  );
}

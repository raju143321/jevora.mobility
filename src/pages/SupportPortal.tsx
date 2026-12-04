import { useCallback, useEffect, useState } from 'react';
import { AlertOctagon, LifeBuoy, Search, ShieldCheck } from 'lucide-react';
import { AppShell, type NavTab } from '../components/AppShell';
import { useAuth } from '../contexts/AuthContext';
import { getSupabaseClient } from '../lib/supabase';
import { formatINR, type SosStatus, type SupportTicketStatus } from '../types/domain';

interface TicketRow {
  id: string;
  user_id: string;
  booking_id: string | null;
  category: string;
  subject: string;
  description: string;
  status: SupportTicketStatus;
  created_at: string;
}

interface SosRow {
  id: string;
  booking_id: string | null;
  triggered_by: string;
  lat: number | null;
  lng: number | null;
  notes: string | null;
  status: SosStatus;
  created_at: string;
}

interface AuditBookingRow {
  id: string;
  status: string;
  pickup_address: string;
  dropoff_address: string;
  agreed_fare_paise: number;
  platform_commission_paise: number;
  created_at: string;
}

export function SupportPortal() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('sos');
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [sosList, setSosList] = useState<SosRow[]>([]);
  const [recentBookings, setRecentBookings] = useState<AuditBookingRow[]>([]);
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const loadDesk = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const [tRes, sRes, bRes] = await Promise.all([
      supabase.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(40),
      supabase.from('emergency_incidents').select('*').order('created_at', { ascending: false }).limit(40),
      supabase
        .from('bookings')
        .select('id, status, pickup_address, dropoff_address, agreed_fare_paise, platform_commission_paise, created_at')
        .order('created_at', { ascending: false })
        .limit(30),
    ]);
    setTickets((tRes.data as TicketRow[]) ?? []);
    setSosList((sRes.data as SosRow[]) ?? []);
    setRecentBookings((bRes.data as AuditBookingRow[]) ?? []);
  }, []);

  useEffect(() => {
    void loadDesk();
  }, [loadDesk]);

  const updateSosStatus = async (id: string, status: SosStatus) => {
    const supabase = getSupabaseClient();
    if (!supabase || !user) return;
    await supabase
      .from('emergency_incidents')
      .update({
        status,
        acknowledged_by: status === 'ACKNOWLEDGED' ? user.id : undefined,
        resolved_by: status === 'RESOLVED' ? user.id : undefined,
      })
      .eq('id', id);
    setNotice(`SOS incident marked ${status}.`);
    await loadDesk();
  };

  const replyAndUpdateTicket = async (ticketId: string, nextStatus: SupportTicketStatus) => {
    const supabase = getSupabaseClient();
    if (!supabase || !user) return;
    const msg = replyText[ticketId]?.trim();
    if (msg) {
      await supabase.from('ticket_messages').insert({
        ticket_id: ticketId,
        sender_id: user.id,
        message: msg,
        is_internal: false,
      });
    }
    await supabase.from('support_tickets').update({ status: nextStatus }).eq('id', ticketId);
    setReplyText((prev) => ({ ...prev, [ticketId]: '' }));
    setNotice(`Ticket updated to ${nextStatus}.`);
    await loadDesk();
  };

  const tabs: NavTab[] = [
    { id: 'sos', label: 'Emergency SOS Desk', icon: <AlertOctagon className="h-4 w-4" /> },
    { id: 'tickets', label: 'Support Tickets', icon: <LifeBuoy className="h-4 w-4" /> },
    { id: 'audit', label: 'Booking Audit', icon: <Search className="h-4 w-4" /> },
  ];

  return (
    <AppShell tabs={tabs} activeTab={activeTab} onSelectTab={setActiveTab} badgeText="AP Support Desk">
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          {notice}
        </div>
      )}

      {activeTab === 'sos' && (
        <div className="jevora-card p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-red-700 flex items-center gap-2">
            <AlertOctagon className="h-5 w-5" />
            Live Emergency SOS Incidents
          </h2>
          {sosList.length === 0 ? (
            <p className="text-xs text-navy-700">No active SOS incidents.</p>
          ) : (
            <div className="space-y-3">
              {sosList.map((s) => (
                <div key={s.id} className="rounded-xl border border-red-200 bg-red-50/40 p-4 text-xs space-y-2">
                  <div className="flex justify-between font-bold">
                    <span>Incident {s.id.slice(0, 8)} · Status: {s.status}</span>
                    <span>{new Date(s.created_at).toLocaleString()}</span>
                  </div>
                  <div>{s.notes || 'Emergency triggered'}</div>
                  {s.lat && s.lng && (
                    <div className="font-mono">Coordinates: {s.lat.toFixed(5)}, {s.lng.toFixed(5)}</div>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void updateSosStatus(s.id, 'ACKNOWLEDGED')}
                      className="jevora-btn-navy py-1.5 px-3 text-xs"
                    >
                      Acknowledge
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateSosStatus(s.id, 'RESOLVED')}
                      className="jevora-btn-primary py-1.5 px-3 text-xs"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Mark Resolved
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'tickets' && (
        <div className="jevora-card p-6 space-y-4">
          <h2 className="font-display text-xl font-bold">Passenger & Captain Support Queue</h2>
          {tickets.length === 0 ? (
            <p className="text-xs text-navy-700">No support tickets open.</p>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => (
                <div key={t.id} className="rounded-xl border border-warm-200 p-4 text-xs space-y-2.5">
                  <div className="flex justify-between font-bold">
                    <span>{t.subject} ({t.category})</span>
                    <span>{t.status}</span>
                  </div>
                  <p className="text-navy-700">{t.description}</p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      className="jevora-input py-1.5 text-xs flex-1 min-w-[200px]"
                      placeholder="Write reply..."
                      value={replyText[t.id] ?? ''}
                      onChange={(e) => setReplyText((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      onClick={() => void replyAndUpdateTicket(t.id, 'IN_PROGRESS')}
                      className="jevora-btn-outline py-1.5 px-3 text-xs"
                    >
                      In Progress
                    </button>
                    <button
                      type="button"
                      onClick={() => void replyAndUpdateTicket(t.id, 'RESOLVED')}
                      className="jevora-btn-primary py-1.5 px-3 text-xs"
                    >
                      Resolve
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="jevora-card p-6 space-y-4">
          <h2 className="font-display text-xl font-bold">Booking Audit Ledger</h2>
          <div className="space-y-2">
            {recentBookings.map((b) => (
              <div key={b.id} className="rounded-xl border border-warm-200 p-3 text-xs flex flex-wrap justify-between gap-2">
                <div>
                  <div className="font-bold">{b.status} · {b.id.slice(0, 8)}</div>
                  <div className="text-navy-700">{b.pickup_address} → {b.dropoff_address}</div>
                </div>
                <div className="font-mono text-right">
                  <div>Fare: {formatINR(b.agreed_fare_paise)}</div>
                  <div className="text-emerald-700">Commission: ₹0</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </AppShell>
  );
}

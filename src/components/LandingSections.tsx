import React, { useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Bike,
  Car,
  CheckCircle2,
  Clock,
  Headphones,
  KeyRound,
  MapPin,
  Navigation,
  PhoneCall,
  Route,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export function LandingSections({
  onSelectCaptainSignup,
  onScrollToAuth,
}: {
  onSelectCaptainSignup: () => void;
  onScrollToAuth: () => void;
}) {
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactRole, setContactRole] = useState('Passenger');
  const [contactMsg, setContactMsg] = useState('');
  const [contactSent, setContactSent] = useState(false);

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setContactSent(true);
    setContactName('');
    setContactEmail('');
    setContactPhone('');
    setContactMsg('');
  };

  return (
    <>
      {/* 1. OUR SERVICES */}
      <section id="services" className="bg-white py-16 border-t border-warm-200">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-10">
          <div>
            <h2 className="font-display text-3xl font-bold text-navy-900">Our Services</h2>
            <div className="mt-2 h-1 w-14 rounded-full bg-lime-500" />
            <p className="mt-3 max-w-2xl text-sm text-navy-700">
              Built for everyday urban mobility across Andhra Pradesh — transparent road-distance fares for riders
              and zero per-ride commission for verified local drivers.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                title: 'Auto-Rickshaw',
                desc: 'Everyday AP city autos with server-calculated road fares and ₹0 commission.',
                icon: Navigation,
                tag: 'Live at Launch',
              },
              {
                title: 'Bike Commute',
                desc: 'Nimble solo city rides built to weave past peak-hour junctions quickly.',
                icon: Bike,
                tag: 'Fleet Category',
              },
              {
                title: 'Executive Cab',
                desc: 'Comfortable air-conditioned sedans for family, airport, and station trips.',
                icon: Car,
                tag: 'Fleet Category',
              },
              {
                title: 'Verified Road Pricing',
                desc: 'OSRM actual road-route calculations shown clearly before you confirm.',
                icon: Route,
                tag: 'Fair Tariff',
              },
              {
                title: 'Temple & Transit Zones',
                desc: 'Dedicated city geofences across Tirupati, Vijayawada, Vizag, and Guntur.',
                icon: MapPin,
                tag: '6 AP Cities',
              },
              {
                title: 'Instant Digital Receipts',
                desc: 'Automatic post-trip receipts displaying exact fare split and ₹0 platform fee.',
                icon: BadgeCheck,
                tag: '100% Transparent',
              },
            ].map(({ title, desc, icon: Icon, tag }) => (
              <div
                key={title}
                className="group rounded-2xl border border-warm-200 bg-warm-50 p-6 transition hover:-translate-y-0.5 hover:border-navy-900/30 hover:shadow-card"
              >
                <div className="flex items-start justify-between">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy-900 text-lime-500">
                    <Icon className="h-6 w-6" />
                  </div>
                  <span className="rounded-full bg-lime-500/25 px-2.5 py-0.5 text-[11px] font-bold text-navy-900">
                    {tag}
                  </span>
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-navy-900">{title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-navy-700">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. WHAT WE OFFER */}
      <section className="bg-warm-50 py-16 border-t border-warm-200">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-10">
          <div>
            <h2 className="font-display text-3xl font-bold text-navy-900">What JEVORA Delivers</h2>
            <div className="mt-2 h-1 w-14 rounded-full bg-lime-500" />
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              {
                img: '/images/jevora-auto.jpg',
                title: 'Verified Local Pickup',
                body: 'Atomic captain matching dispatches nearby 7-gate verified Auto Captains with live ETA tracking.',
              },
              {
                img: '/images/jevora-hero.jpg',
                title: 'Transparent Fair Fares',
                body: 'Every rupee is itemized upfront from real road distance—no hidden surges or surprise deductions.',
              },
              {
                img: '/images/jevora-fleet.jpg',
                title: 'Built for Andhra Pradesh',
                body: 'Operating across Vijayawada, Visakhapatnam, Guntur, Tirupati, Rajahmundry, and Kakinada.',
              },
            ].map((card) => (
              <div key={card.title} className="overflow-hidden rounded-2xl border border-warm-200 bg-white shadow-card">
                <div className="h-44 w-full overflow-hidden bg-navy-900">
                  <img src={card.img} alt={card.title} className="h-full w-full object-cover" />
                </div>
                <div className="p-5">
                  <h3 className="font-display text-lg font-bold text-navy-900">{card.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-navy-700">{card.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. EARN WITH JEVORA (CAPTAIN SPOTLIGHT) */}
      <section className="bg-navy-900 py-16 text-warm-50">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-3xl border border-white/15 shadow-2xl">
              <img
                src="/images/jevora-auto.jpg"
                alt="JEVORA Auto Captain keeping 100% of every fare"
                className="h-72 sm:h-80 w-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-lime-500/40 bg-navy-800 px-3 py-1 text-xs font-bold text-lime-400">
              <Sparkles className="h-3.5 w-3.5" />
              Zero Commission Mobility
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-bold leading-tight">
              Earn Full with <span className="text-lime-500">JEVORA</span>
            </h2>
            <div className="h-1 w-14 rounded-full bg-lime-500" />
            <p className="text-sm leading-relaxed text-warm-200/85">
              Become a verified JEVORA Auto Captain. Ride on your schedule, keep{' '}
              <strong className="text-warm-50">100% of every agreed ride fare</strong> with ₹0 per-ride commission,
              and activate a flexible Weekly or Monthly pass.
            </p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={onSelectCaptainSignup} className="jevora-btn-primary">
                <span>Start Earning as Captain</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onScrollToAuth}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 px-5 py-3 text-sm font-semibold text-warm-50 hover:bg-navy-800"
              >
                Captain Sign In
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. SAFETY FOR ALL */}
      <section id="safety" className="bg-lime-500/15 py-16 border-y border-lime-500/30">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-10">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 space-y-3">
              <span className="inline-block rounded-full bg-navy-900 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-lime-400">
                Safety First Architecture
              </span>
              <h2 className="font-display text-3xl font-bold text-navy-900">Safety for Every Journey</h2>
              <p className="text-sm text-navy-800 leading-relaxed">
                From strict 7-gate document verification before dispatch to scoped live GPS visibility and instant
                Emergency SOS escalation, JEVORA protects both passengers and captains.
              </p>
            </div>

            <div className="lg:col-span-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {[
                {
                  icon: ShieldCheck,
                  title: '7-Gate Captain KYC',
                  text: 'Driving Licence, RC, Insurance, PUC, Permit, and Fitness Certificate verified before going online.',
                },
                {
                  icon: KeyRound,
                  title: '4-Digit Boarding OTP',
                  text: 'Trips cannot transition to started without passenger OTP verification at pickup.',
                },
                {
                  icon: Headphones,
                  title: '24×7 AP Support Desk',
                  text: 'Direct support ticketing, booking audit logs, and dedicated emergency incident triage.',
                },
                {
                  icon: Star,
                  title: 'Trusted Contacts & SOS',
                  text: 'One-tap SOS alert and live trip share link scoped exclusively to your active booking.',
                },
              ].map(({ icon: Icon, title, text }) => (
                <div key={title} className="rounded-2xl border border-navy-900/10 bg-white p-4 shadow-sm">
                  <Icon className="h-6 w-6 text-navy-900" />
                  <h3 className="mt-2.5 font-display text-sm font-bold text-navy-900">{title}</h3>
                  <p className="mt-1 text-xs text-navy-700 leading-relaxed">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 5. ABOUT US */}
      <section id="about" className="bg-white py-16">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6 space-y-4">
            <h2 className="font-display text-3xl font-bold text-navy-900">About JEVORA Mobility</h2>
            <div className="h-1 w-14 rounded-full bg-lime-500" />
            <p className="text-sm font-semibold text-navy-900">
              Fair fares for commuters. Full earnings for local captains.
            </p>
            <p className="text-xs leading-relaxed text-navy-700">
              Conventional ride platforms deduct steep per-ride commissions from drivers while inflating passenger
              prices. JEVORA replaces per-ride commission with a flat, admin-configurable captain subscription pass—so
              Auto Captains in Andhra Pradesh take home 100% of what passengers pay.
            </p>
            <div className="grid grid-cols-3 gap-3 pt-2">
              <div className="rounded-xl bg-warm-50 p-3 text-center border border-warm-200">
                <div className="font-display text-xl font-bold text-navy-900">₹0</div>
                <div className="text-[11px] text-navy-700">Ride Commission</div>
              </div>
              <div className="rounded-xl bg-warm-50 p-3 text-center border border-warm-200">
                <div className="font-display text-xl font-bold text-navy-900">6 Cities</div>
                <div className="text-[11px] text-navy-700">Andhra Pradesh</div>
              </div>
              <div className="rounded-xl bg-warm-50 p-3 text-center border border-warm-200">
                <div className="font-display text-xl font-bold text-navy-900">4 Portals</div>
                <div className="text-[11px] text-navy-700">Role-Secured</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-3xl border border-warm-200 shadow-card">
              <img
                src="/images/jevora-fleet.jpg"
                alt="JEVORA Andhra Pradesh mobility fleet"
                className="h-72 w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 6. CONTACT US */}
      <section id="contact" className="bg-warm-50 py-16 border-t border-warm-200">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-5">
            <div>
              <h2 className="font-display text-3xl font-bold text-navy-900">You Can Reach Us Here</h2>
              <p className="mt-1 text-xs text-navy-700">
                Questions about passenger rides, captain onboarding, or Andhra Pradesh city operations? Send a message.
              </p>
            </div>

            {contactSent ? (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-xs text-emerald-950 flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
                <div>
                  <div className="font-bold">Inquiry Recorded</div>
                  <p className="mt-1">
                    Thank you for contacting JEVORA. Sign in anytime to track live support tickets inside your portal.
                  </p>
                  <button
                    type="button"
                    onClick={() => setContactSent(false)}
                    className="mt-2 font-bold underline"
                  >
                    Send another message
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleContactSubmit} className="jevora-card p-6 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      className="jevora-input"
                      placeholder="Enter your name"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Email Address</label>
                    <input
                      type="email"
                      required
                      className="jevora-input"
                      placeholder="you@example.com"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Mobile Number</label>
                    <input
                      type="tel"
                      required
                      className="jevora-input"
                      placeholder="+91 98765 43210"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">You are a</label>
                    <select
                      className="jevora-input"
                      value={contactRole}
                      onChange={(e) => setContactRole(e.target.value)}
                    >
                      <option value="Passenger">Passenger</option>
                      <option value="Auto Captain">Auto Captain</option>
                      <option value="Partner / Fleet">Partner / Fleet</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Message</label>
                  <textarea
                    required
                    rows={3}
                    className="jevora-input"
                    placeholder="Enter your question or city onboarding request..."
                    value={contactMsg}
                    onChange={(e) => setContactMsg(e.target.value)}
                  />
                </div>
                <button type="submit" className="jevora-btn-primary w-full sm:w-auto">
                  Submit Inquiry
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="jevora-card p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-navy-900">Andhra Pradesh Operations</h3>
              <div className="space-y-3 text-xs text-navy-700">
                <div className="flex items-start gap-2.5">
                  <MapPin className="h-4 w-4 text-navy-900 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-navy-900">Launch Corridors</div>
                    Vijayawada · Visakhapatnam · Guntur · Tirupati · Rajahmundry · Kakinada
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Clock className="h-4 w-4 text-navy-900 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-navy-900">Support Availability</div>
                    24×7 In-App Support Tickets & Emergency SOS Desk
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <PhoneCall className="h-4 w-4 text-navy-900 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-navy-900">Emergency Helpline</div>
                    Use the in-app SOS trigger or dial 112 in emergencies.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. FOOTER */}
      <footer className="bg-navy-950 text-warm-200 py-10 border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <BrandLogo dark />
            <p className="text-xs text-warm-200/70">
              PAY FAIR. EARN FULL. RIDE SMART. — Zero-Commission Mobility for Andhra Pradesh.
            </p>
          </div>
          <div className="flex flex-wrap gap-5 text-xs font-semibold">
            <a href="#home" className="hover:text-lime-400">Home</a>
            <a href="#services" className="hover:text-lime-400">Services</a>
            <a href="#safety" className="hover:text-lime-400">Safety</a>
            <a href="#about" className="hover:text-lime-400">About</a>
            <a href="#contact" className="hover:text-lime-400">Contact</a>
          </div>
        </div>
      </footer>
    </>
  );
}

import { useEffect, useState } from 'react';
import { Award, MapPin, ShieldCheck, Zap } from 'lucide-react';

export interface BrandSlide {
  id: string;
  imageSrc: string;
  badge: string;
  title: string;
  subtitle: string;
  panOrigin: string;
}

const BRAND_SLIDES: BrandSlide[] = [
  {
    id: 'fleet-hero',
    imageSrc: '/images/jevora-hero.jpg',
    badge: 'Ride · Auto · Cab',
    title: 'One Brand… Endless Journeys…',
    subtitle: 'Move With Purpose across Andhra Pradesh with ₹0 per-ride commission.',
    panOrigin: 'center center',
  },
  {
    id: 'auto-city',
    imageSrc: '/images/jevora-auto.jpg',
    badge: 'Auto Captain',
    title: 'Zero Commission. 100% Fair Fare.',
    subtitle: 'Verified local Auto Captains keeping every rupee of the agreed fare.',
    panOrigin: 'left center',
  },
  {
    id: 'smart-mobility',
    imageSrc: '/images/jevora-fleet.jpg',
    badge: 'Smart Mobility',
    title: 'Safe Journeys. Fast Bookings.',
    subtitle: 'Real road-distance pricing, live ride tracking & 24/7 AP support.',
    panOrigin: 'right center',
  },
];

const PILLARS = [
  { label: 'Safe Journeys', icon: ShieldCheck },
  { label: 'Fast Bookings', icon: Zap },
  { label: 'Premium Experience', icon: Award },
  { label: 'Smart Mobility', icon: MapPin },
];

export function JevoraBrandShowcase({
  variant = 'hero',
  roleHint,
}: {
  variant?: 'hero' | 'banner';
  roleHint?: string;
}) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % BRAND_SLIDES.length);
    }, 4800);
    return () => window.clearInterval(timer);
  }, []);

  if (variant === 'banner') {
    const active = BRAND_SLIDES[activeIndex];
    return (
      <div className="relative overflow-hidden rounded-2xl border border-navy-800 bg-navy-900 text-warm-50 shadow-card">
        <div className="relative h-36 sm:h-44 w-full overflow-hidden">
          {BRAND_SLIDES.map((slide, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <img
                key={slide.id}
                src={slide.imageSrc}
                alt={slide.title}
                onError={(e) => {
                  const target = e.currentTarget;
                  if (!target.src.endsWith('/images/jevora-hero.jpg')) {
                    target.src = '/images/jevora-hero.jpg';
                  }
                }}
                style={{ transformOrigin: slide.panOrigin }}
                className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${
                  isCurrent ? 'opacity-100 animate-jevora-kenburns' : 'opacity-0 pointer-events-none'
                }`}
              />
            );
          })}
          <div className="absolute inset-0 bg-gradient-to-r from-navy-950/90 via-navy-900/65 to-navy-950/35" />

          <div className="relative z-10 flex h-full flex-col justify-between p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-lime-500/40 bg-navy-950/75 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-lime-400 backdrop-blur-sm">
                {active.badge}
              </span>
              {roleHint && (
                <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-warm-50 backdrop-blur-sm">
                  {roleHint}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-warm-50">
                  {active.title}
                </h2>
                <p className="text-xs text-warm-200/85 max-w-xl">{active.subtitle}</p>
              </div>

              <div className="flex items-center gap-1.5">
                {BRAND_SLIDES.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Show slide ${idx + 1}: ${s.badge}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`h-2 rounded-full transition-all duration-300 ${
                      idx === activeIndex ? 'w-6 bg-lime-500' : 'w-2 bg-white/40 hover:bg-white/70'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const current = BRAND_SLIDES[activeIndex];

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-navy-950 shadow-2xl">
        <div className="relative aspect-[16/9] w-full overflow-hidden">
          {BRAND_SLIDES.map((slide, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <img
                key={slide.id}
                src={slide.imageSrc}
                alt={slide.title}
                onError={(e) => {
                  const target = e.currentTarget;
                  if (!target.src.endsWith('/images/jevora-hero.jpg')) {
                    target.src = '/images/jevora-hero.jpg';
                  }
                }}
                style={{ transformOrigin: slide.panOrigin }}
                className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${
                  isCurrent ? 'opacity-100 animate-jevora-kenburns' : 'opacity-0 pointer-events-none'
                }`}
              />
            );
          })}

          {/* Subtle bottom gradient for overlay legibility without hiding the artwork */}
          <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-navy-950/95 via-navy-950/55 to-transparent" />

          {/* Animated floating slide caption & controls */}
          <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-4 p-4 sm:p-5">
            <div className="space-y-1">
              <span className="inline-block rounded-full bg-lime-500 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-navy-900">
                {current.badge}
              </span>
              <div className="font-display text-sm sm:text-base font-bold text-warm-50">
                {current.title}
              </div>
              <div className="text-[11px] sm:text-xs text-warm-200/85 line-clamp-1">
                {current.subtitle}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 pb-1">
              {BRAND_SLIDES.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Select ${s.badge} slide`}
                  onClick={() => setActiveIndex(idx)}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    idx === activeIndex ? 'w-7 bg-lime-500' : 'w-2 bg-white/45 hover:bg-white/75'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Four Mobility Pillars matching the JEVORA artwork */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {PILLARS.map(({ label, icon: Icon }) => (
          <div
            key={label}
            className="flex items-center gap-2 rounded-xl border border-white/10 bg-navy-800/75 px-3 py-2 text-xs font-semibold text-warm-50"
          >
            <Icon className="h-4 w-4 shrink-0 text-lime-500" />
            <span className="truncate">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

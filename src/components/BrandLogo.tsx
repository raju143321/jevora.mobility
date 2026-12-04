import { Navigation } from 'lucide-react';

export function BrandLogo({ dark = true, compact = false }: { dark?: boolean; compact?: boolean }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime-500 text-navy-900 shadow-glow">
        <Navigation className="h-5 w-5 fill-navy-900" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className={`font-display text-xl font-bold tracking-tight ${dark ? 'text-warm-50' : 'text-navy-900'}`}>
            JEVORA
          </div>
          <div className={`text-[10px] font-semibold uppercase tracking-[0.18em] ${dark ? 'text-lime-400' : 'text-navy-700'}`}>
            Pay Fair · Earn Full
          </div>
        </div>
      )}
    </div>
  );
}

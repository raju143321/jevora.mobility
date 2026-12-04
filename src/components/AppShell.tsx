import React from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { BrandLogo } from './BrandLogo';
import { ConfigBanner } from './ConfigBanner';
import { JevoraBrandShowcase } from './JevoraBrandShowcase';
import type { UserRole } from '../types/domain';

export interface NavTab {
  id: string;
  label: string;
  icon: React.ReactNode;
}

const ROLE_LABELS: Record<UserRole, string> = {
  passenger: 'Passenger Portal',
  captain: 'Auto Captain Portal',
  admin: 'Admin Operations',
  support: 'Customer Support Desk',
};

export function AppShell({
  tabs,
  activeTab,
  onSelectTab,
  children,
  badgeText,
}: {
  tabs: NavTab[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  children: React.ReactNode;
  badgeText?: string;
}) {
  const { profile, role, signOut } = useAuth();

  return (
    <div className="min-h-screen bg-warm-50 text-navy-900 flex flex-col">
      <ConfigBanner />
      <header className="sticky top-0 z-30 relative overflow-hidden border-b border-navy-800 bg-navy-900 text-warm-50">
        <img
          src="/images/jevora-hero.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-15"
        />
        <div className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <BrandLogo dark />
            {role && (
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-lime-500/30 bg-navy-800 px-3 py-1 text-xs font-semibold text-lime-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                {ROLE_LABELS[role]}
              </span>
            )}
            {badgeText && (
              <span className="hidden md:inline-flex rounded-full bg-lime-500 px-2.5 py-0.5 text-xs font-bold text-navy-900">
                {badgeText}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {profile && (
              <div className="hidden text-right sm:block">
                <div className="text-xs font-semibold text-warm-50">
                  {profile.fullName || profile.phone || profile.email || 'JEVORA Member'}
                </div>
                <div className="text-[11px] text-warm-200/70">Andhra Pradesh Launch</div>
              </div>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-navy-800 px-3 py-2 text-xs font-semibold text-warm-50 hover:bg-navy-700 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>

        {/* Desktop horizontal nav */}
        <nav className="relative z-10 border-t border-white/10 bg-navy-950/75 px-4 sm:px-6 backdrop-blur-sm">
          <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto py-1.5">
            {tabs.map((tab) => {
              const active = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-lime-500 text-navy-900 shadow-sm'
                      : 'text-warm-200/80 hover:bg-navy-800 hover:text-warm-50'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>

      <footer className="mx-auto w-full max-w-7xl px-4 pb-8 pt-2 sm:px-6">
        <JevoraBrandShowcase variant="banner" roleHint={role ? ROLE_LABELS[role] : undefined} />
      </footer>
    </div>
  );
}

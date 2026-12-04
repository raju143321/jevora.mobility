import { AlertTriangle } from 'lucide-react';
import { getEnvConfig } from '../config/env';

export function ConfigBanner() {
  const { isSupabaseConfigured } = getEnvConfig();
  if (isSupabaseConfigured) return null;

  return (
    <div className="border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
      <div className="mx-auto flex max-w-7xl items-center gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
        <span>
          <strong>Backend Credentials Required:</strong> Set{' '}
          <code className="rounded bg-amber-200/70 px-1 py-0.5 font-mono">VITE_SUPABASE_URL</code> and{' '}
          <code className="rounded bg-amber-200/70 px-1 py-0.5 font-mono">VITE_SUPABASE_ANON_KEY</code> in{' '}
          <code className="rounded bg-amber-200/70 px-1 py-0.5 font-mono">.env</code> and apply migrations in{' '}
          <code className="rounded bg-amber-200/70 px-1 py-0.5 font-mono">supabase/migrations/</code>. No simulated captains or GPS data are shown in production.
        </span>
      </div>
    </div>
  );
}

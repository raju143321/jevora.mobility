export interface EnvConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  isSupabaseConfigured: boolean;
  osrmBaseUrl: string;
  nominatimBaseUrl: string;
  paymentGatewayProvider: string;
  paymentGatewayPublicKey: string;
  vapidPublicKey: string;
}

export function getEnvConfig(): EnvConfig {
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

  return {
    supabaseUrl,
    supabaseAnonKey,
    isSupabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
    osrmBaseUrl: (import.meta.env.VITE_OSRM_BASE_URL ?? 'https://router.project-osrm.org').trim(),
    nominatimBaseUrl: (import.meta.env.VITE_NOMINATIM_BASE_URL ?? 'https://nominatim.openstreetmap.org').trim(),
    paymentGatewayProvider: (import.meta.env.VITE_PAYMENT_GATEWAY_PROVIDER ?? 'razorpay').trim(),
    paymentGatewayPublicKey: (import.meta.env.VITE_PAYMENT_GATEWAY_PUBLIC_KEY ?? '').trim(),
    vapidPublicKey: (import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim(),
  };
}

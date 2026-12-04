import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/**
 * Authorized Competitor Price Intelligence Adapter.
 * Strictly prohibits scraping private apps or inventing quotes.
 * If no authorized/licensed API URL & Key are configured, returns explicit UNAVAILABLE status.
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { fareEstimateId, serviceAreaId, jevoraFarePaise } = await req.json();
    const apiUrl = Deno.env.get('COMPETITOR_BENCHMARK_API_URL');
    const apiKey = Deno.env.get('COMPETITOR_BENCHMARK_API_KEY');

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    if (!apiUrl || !apiKey) {
      await supabase.from('competitor_quotes').insert({
        fare_estimate_id: fareEstimateId ?? null,
        service_area_id: serviceAreaId,
        provider_name: 'Licensed Market Feed',
        source_type: 'UNAVAILABLE',
        quoted_fare_paise: null,
        jevora_fare_paise: jevoraFarePaise,
        status: 'UNAVAILABLE',
        notes: 'No authorized or licensed competitor API configured. JEVORA fare calculated independently.',
      });

      return new Response(
        JSON.stringify({
          available: false,
          sourceType: 'UNAVAILABLE',
          reason: 'No authorized/licensed competitor benchmark API configured.',
          quotes: [],
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const feedRes = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ serviceAreaId, fareEstimateId }),
    });

    if (!feedRes.ok) {
      return new Response(
        JSON.stringify({
          available: false,
          sourceType: 'UNAVAILABLE',
          reason: `Authorized feed returned HTTP ${feedRes.status}`,
          quotes: [],
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const feedJson = await feedRes.json();
    return new Response(
      JSON.stringify({
        available: true,
        sourceType: 'AUTHORIZED_API',
        quotes: feedJson.quotes ?? [],
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

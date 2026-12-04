import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const body = await req.json();
    const {
      serviceAreaId,
      pickupLat,
      pickupLng,
      dropoffLat,
      dropoffLng,
      waitingMins = 0,
      tollsPaise = 0,
    } = body;

    // Resolve actual road route server-side via configured OSRM endpoint
    const osrmBase = Deno.env.get('OSRM_BASE_URL') ?? 'https://router.project-osrm.org';
    const routeUrl = `${osrmBase}/route/v1/driving/${pickupLng},${pickupLat};${dropoffLng},${dropoffLat}?overview=false`;
    const routeRes = await fetch(routeUrl);
    if (!routeRes.ok) {
      return new Response(
        JSON.stringify({ error: 'ROUTING_PROVIDER_UNAVAILABLE', message: 'Unable to compute real road distance' }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const routeJson = await routeRes.json();
    const route = routeJson?.routes?.[0];
    if (!route || !route.distance || !route.duration) {
      return new Response(
        JSON.stringify({ error: 'ROUTE_NOT_FOUND', message: 'No valid road route between coordinates' }),
        { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data, error } = await supabase.rpc('calculate_server_fare', {
      p_service_area_id: serviceAreaId,
      p_pickup_lat: pickupLat,
      p_pickup_lng: pickupLng,
      p_dropoff_lat: dropoffLat,
      p_dropoff_lng: dropoffLng,
      p_road_distance_m: Math.round(route.distance),
      p_estimated_duration_s: Math.round(route.duration),
      p_waiting_mins: waitingMins,
      p_tolls_paise: tollsPaise,
      p_route_source: 'osrm-server',
    });

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ estimate: data }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

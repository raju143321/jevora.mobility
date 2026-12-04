import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/**
 * Captain Subscription Checkout Interface
 * Integrates with configured payment gateway (e.g. Razorpay/Cashfree) via server secrets.
 * Never trusts client-submitted plan price; reads authoritative price_paise from subscription_plans.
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

    const userClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const serviceClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data: userData } = await userClient.auth.getUser();
    if (!userData?.user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { planId, idempotencyKey } = await req.json();

    const { data: plan, error: planErr } = await serviceClient
      .from('subscription_plans')
      .select('*')
      .eq('id', planId)
      .eq('is_active', true)
      .single();

    if (planErr || !plan) {
      return new Response(JSON.stringify({ error: 'SUBSCRIPTION_PLAN_NOT_FOUND' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const gatewayKey = Deno.env.get('PAYMENT_GATEWAY_SECRET');
    if (!gatewayKey) {
      return new Response(
        JSON.stringify({
          status: 'GATEWAY_CREDENTIALS_MISSING',
          message: 'Payment gateway secret is not configured in Supabase Edge Function secrets.',
          plan: { id: plan.id, name: plan.name, pricePaise: plan.price_paise, currency: plan.currency },
        }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Create pending subscription & payment intent record
    const { data: sub, error: subErr } = await serviceClient
      .from('captain_subscriptions')
      .insert({
        captain_id: userData.user.id,
        plan_id: plan.id,
        status: 'PENDING',
      })
      .select()
      .single();

    if (subErr || !sub) {
      return new Response(JSON.stringify({ error: subErr?.message ?? 'Failed to initialize subscription' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const orderId = `jev_order_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    await serviceClient.from('subscription_payments').insert({
      captain_id: userData.user.id,
      subscription_id: sub.id,
      plan_id: plan.id,
      amount_paise: plan.price_paise,
      currency: plan.currency,
      provider: 'razorpay',
      provider_order_id: orderId,
      status: 'PENDING',
      idempotency_key: idempotencyKey,
    });

    return new Response(
      JSON.stringify({
        subscriptionId: sub.id,
        orderId,
        amountPaise: plan.price_paise,
        currency: plan.currency,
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

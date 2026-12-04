import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Authentication required' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) {
      return new Response(JSON.stringify({ error: 'Invalid user session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { message, history = [], role = 'passenger' } = (await req.json()) as {
      message: string;
      history?: ChatMessage[];
      role?: string;
    };

    if (!message || !message.trim()) {
      return new Response(JSON.stringify({ error: 'Message is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Fetch live RLS-scoped ground-truth context from Supabase
    const [{ data: areas }, { data: plans }, { data: fares }] = await Promise.all([
      supabase.from('service_areas').select('city, name, radius_km, min_legal_base_fare_paise').eq('is_active', true),
      supabase.from('subscription_plans').select('name, billing_cycle, duration_days, price_paise').eq('is_active', true),
      supabase.from('fare_configs').select('service_area_id, base_fare_paise, per_km_paise, tax_rate_bps').eq('is_active', true),
    ]);

    const systemPrompt = [
      'You are JEVORA Assist, the official AI mobility assistant for JEVORA in Andhra Pradesh, India.',
      'Tagline: PAY FAIR. EARN FULL. RIDE SMART.',
      'Business model: ₹0 per-ride commission; Auto Captains keep 100% of every agreed fare and pay configurable weekly/monthly subscriptions.',
      `Current user role: ${role}.`,
      `Active AP Service Areas: ${JSON.stringify(areas ?? [])}.`,
      `Active Subscription Plans (paise): ${JSON.stringify(plans ?? [])}.`,
      `Active Fare Rules (paise): ${JSON.stringify(fares ?? [])}.`,
      'Rules: Never invent live captain locations, fake rides, or competitor prices. Be concise, accurate, and helpful.',
    ].join('\n');

    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    if (geminiKey) {
      const contents = [
        ...history.slice(-8).map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        { role: 'user', parts: [{ text: message }] },
      ];

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { temperature: 0.3, maxOutputTokens: 500 },
          }),
        }
      );

      if (geminiRes.ok) {
        const json = await geminiRes.json();
        const reply = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (reply) {
          return new Response(
            JSON.stringify({ mode: 'LIVE_GEMINI', reply }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
      }
    }

    const openAiKey = Deno.env.get('OPENAI_API_KEY');
    if (openAiKey) {
      const openAiRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0.3,
          max_tokens: 500,
          messages: [
            { role: 'system', content: systemPrompt },
            ...history.slice(-8).map((m) => ({ role: m.role, content: m.content })),
            { role: 'user', content: message },
          ],
        }),
      });

      if (openAiRes.ok) {
        const json = await openAiRes.json();
        const reply = json?.choices?.[0]?.message?.content;
        if (reply) {
          return new Response(
            JSON.stringify({ mode: 'LIVE_OPENAI', reply }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
      }
    }

    return new Response(
      JSON.stringify({
        mode: 'LLM_KEY_MISSING',
        reply: null,
        reason: 'Configure GEMINI_API_KEY or OPENAI_API_KEY in Supabase Edge Function secrets for generative AI replies.',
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

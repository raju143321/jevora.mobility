import { useEffect, useRef, useState } from 'react';
import { Bot, LifeBuoy, Send, Sparkles, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getEnvConfig } from '../config/env';
import { jevoraApi } from '../services/jevoraApi';
import {
  generateDeterministicReply,
  getRoleQuickPrompts,
  type AiChatMessage,
} from '../core/aiAssistant';
import type { ServiceArea, SubscriptionPlan } from '../types/domain';

export function JevoraAiChatbot() {
  const { role, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [serviceAreas, setServiceAreas] = useState<ServiceArea[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [messages, setMessages] = useState<AiChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Hi! I am JEVORA Assist. Ask me anything about fares, ₹0 commission, Andhra Pradesh cities, Captain KYC, subscriptions, or ride safety.',
      mode: 'JEVORA_COPILOT',
      timestamp: new Date().toISOString(),
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !getEnvConfig().isSupabaseConfigured) return;
    let active = true;
    Promise.all([
      jevoraApi.listServiceAreas().catch(() => [] as ServiceArea[]),
      jevoraApi.listSubscriptionPlans().catch(() => [] as SubscriptionPlan[]),
    ]).then(([areas, subPlans]) => {
      if (!active) return;
      setServiceAreas(areas);
      setPlans(subPlans);
    });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;

    const userMsg: AiChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setBusy(true);

    try {
      const res = await jevoraApi.askAiAssistant({
        message: trimmed,
        history: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        role: role ?? 'passenger',
      });

      const replyText =
        res.reply ||
        generateDeterministicReply(trimmed, {
          role: role ?? 'passenger',
          serviceAreas,
          plans,
        });

      const botMsg: AiChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: replyText,
        mode: res.reply ? 'LIVE_AI' : 'JEVORA_COPILOT',
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch {
      const fallback = generateDeterministicReply(trimmed, {
        role: role ?? 'passenger',
        serviceAreas,
        plans,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: fallback,
          mode: 'JEVORA_COPILOT',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleEscalateToSupport = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const transcript = messages
        .slice(-6)
        .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
        .join('\n');
      await jevoraApi.createSupportTicket({
        category: role === 'captain' ? 'CAPTAIN_SUPPORT' : 'PASSENGER_SUPPORT',
        subject: 'Escalated from JEVORA AI Assist',
        description: transcript,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `sys_${Date.now()}`,
          role: 'assistant',
          content: 'Support ticket created! Our Andhra Pradesh support desk will review your chat transcript.',
          mode: 'JEVORA_COPILOT',
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: `Could not create ticket: ${(err as Error).message}`,
          mode: 'JEVORA_COPILOT',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const quickPrompts = getRoleQuickPrompts(role ?? 'passenger');

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end">
      {open && (
        <div
          role="dialog"
          aria-label="JEVORA AI Assistant"
          className="mb-3 flex h-[480px] w-[340px] sm:w-[390px] flex-col overflow-hidden rounded-3xl border border-navy-800 bg-warm-50 shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between bg-navy-900 px-4 py-3 text-warm-50">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime-500 text-navy-900">
                <Bot className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 font-display text-sm font-bold">
                  <span>JEVORA Assist</span>
                  <Sparkles className="h-3.5 w-3.5 text-lime-500" />
                </div>
                <div className="text-[10px] text-lime-400 font-semibold uppercase tracking-wider">
                  AI Mobility Copilot · {role ?? 'passenger'}
                </div>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close AI Chatbot"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1.5 text-warm-200 hover:bg-navy-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-navy-900 text-warm-50 rounded-br-sm'
                      : 'border border-warm-200 bg-white text-navy-900 rounded-bl-sm shadow-sm'
                  }`}
                >
                  {m.content}
                </div>
                {m.role === 'assistant' && m.mode && (
                  <span className="mt-1 px-1 text-[10px] text-navy-700/60">
                    {m.mode === 'LIVE_AI' ? 'Powered by Live LLM' : 'JEVORA Grounded Copilot'}
                  </span>
                )}
              </div>
            ))}
            {busy && (
              <div className="text-[11px] font-semibold text-navy-700/70">JEVORA Assist is thinking...</div>
            )}
          </div>

          {/* Quick Prompt Chips */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-warm-200 bg-warm-100/70 px-3 py-2">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={busy}
                onClick={() => void sendMessage(prompt)}
                className="shrink-0 rounded-full border border-navy-900/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-lime-500/25 transition"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex items-center gap-2 border-t border-warm-200 bg-white p-3"
          >
            <input
              type="text"
              className="jevora-input py-2 text-xs"
              placeholder="Ask JEVORA Assist..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send message"
              className="jevora-btn-primary px-3 py-2"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>

          {user && (
            <button
              type="button"
              onClick={() => void handleEscalateToSupport()}
              disabled={busy}
              className="flex items-center justify-center gap-1.5 border-t border-warm-200 bg-warm-50 py-1.5 text-[11px] font-semibold text-navy-700 hover:bg-warm-100"
            >
              <LifeBuoy className="h-3.5 w-3.5" />
              <span>Escalate Chat to Human Support</span>
            </button>
          )}
        </div>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open JEVORA AI Chatbot"
        className="inline-flex items-center gap-2 rounded-full border border-lime-500/40 bg-navy-900 px-4 py-3 text-xs font-bold text-warm-50 shadow-xl transition hover:bg-navy-800 hover:scale-[1.03]"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-lime-500 text-navy-900">
          <Bot className="h-3.5 w-3.5" />
        </span>
        <span>JEVORA AI</span>
      </button>
    </div>
  );
}

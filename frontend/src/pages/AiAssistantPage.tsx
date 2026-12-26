import React, { useEffect, useState } from 'react';
import { Bot, CheckCircle2, MapPin, Send, ShoppingBag, Sparkles, Terminal, User } from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { Link } from 'react-router-dom';
import { McpToolTrace } from '../types';
import { formatINR } from '../utils/currency';
import { VoiceInput } from '../components/VoiceInput';
import { TeluguSpeech } from '../components/TeluguSpeech';
import { translateTeluguReply } from '../utils/teluguTranslation';
import { FoodSuggestions } from '../components/FoodSuggestions';

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  providerUsed?: 'openai' | 'gemini' | 'mistral' | 'demo';
  providerNotice?: string;
  traces?: McpToolTrace[];
  requiresOrderConfirmation?: boolean;
  confirmationId?: string;
}

export const AiAssistantPage: React.FC = () => {
  const {
    cart,
    setCartState,
    refreshCart,
    refreshOrders,
    availableCities,
    selectedCity,
    setSelectedCity,
  } = useApp();
  const [provider, setProvider] = useState<'auto' | 'openai' | 'gemini' | 'mistral' | 'demo'>('auto');
  const [activeEngine, setActiveEngine] = useState<'openai' | 'gemini' | 'mistral' | 'demo'>('demo');
  const [providerStatus, setProviderStatus] = useState<import('../types').ProviderStatusReport | null>(null);
  const [sessionId] = useState<string>(() => {
    if (typeof window === 'undefined') return 'web-session';
    const existing = sessionStorage.getItem('tg_ai_session_id');
    if (existing) return existing;
    const created = `web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem('tg_ai_session_id', created);
    return created;
  });

  const refreshProviderStatus = () => {
    api
      .getProviderStatus()
      .then((s) => {
        setProviderStatus(s);
        if (s.defaultProvider !== 'auto') {
          setProvider(s.defaultProvider);
          setActiveEngine(s.defaultProvider);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshProviderStatus();
  }, []);

  const dynamicPrompts = selectedCity !== 'All'
    ? [
        `Find open restaurants in ${selectedCity}`,
        `Find vegetarian Biryani in ${selectedCity} under ₹300`,
        `Find Chinese food in ${selectedCity} below ₹200`,
        'View cart',
        'Preview my order',
        'Track my order',
      ]
    : [
        'Find open restaurants across all cities',
        'Find vegetarian Biryani under ₹300 across all cities',
        'What cities are supported?',
        'View cart',
        'Preview my order',
        'Track my order',
      ];

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'Hi! I am **Twiggy Genie AI**, connected to our structured **Model Context Protocol (MCP)** tools. Tell me what you are craving, and I will discover restaurants, customize dishes, manage your cart, and help place your demo order!',
    },
  ]);
  const [input, setInput] = useState('');
  const [voiceLanguage, setVoiceLanguage] = useState('en-IN');
  const [sending, setSending] = useState(false);
  const [pendingConfirmationId, setPendingConfirmationId] = useState<string | null>(null);
  const cartSignature = JSON.stringify(cart.items.map((item) => [item.cartItemId, item.quantity, item.unitPrice]));
  useEffect(() => {
    setPendingConfirmationId(null);
  }, [cartSignature]);

  const sendCommand = async (commandText: string, confirmationId?: string) => {
    const trimmed = commandText.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await api.sendAssistantCommand(trimmed, provider, sessionId, selectedCity, confirmationId);
      if (res.providerUsed) setActiveEngine(res.providerUsed);
      refreshProviderStatus();
      setCartState(res.cart);
      void refreshCart();
      setPendingConfirmationId(res.confirmationId || null);
      if (res.latestOrderId) {
        refreshOrders();
      }
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        sender: 'assistant',
        text: res.reply,
        providerUsed: res.providerUsed,
        providerNotice: res.providerNotice,
        traces: res.toolTraces,
        requiresOrderConfirmation: res.requiresOrderConfirmation,
        confirmationId: res.confirmationId,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          sender: 'assistant',
          text: err instanceof Error ? err.message : 'Something went wrong executing the MCP command.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#FF6B2C]">
            <Sparkles className="w-3.5 h-3.5" /> Interactive MCP Demo
          </div>
          <h1 className="text-3xl font-bold text-[#FFF8F0] mt-1">
            Order Food with Natural Language
          </h1>
          <p className="text-sm text-[#E8D9C5]/75 mt-1">
            Backend MCP tools: `search_restaurants`, `search_dishes`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {availableCities.length > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#26201C] border border-white/10 text-xs">
              <MapPin className="w-3.5 h-3.5 text-[#FF6B2C]" />
              <span className="text-[#E8D9C5]/70">City:</span>
              <select
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value)}
                className="bg-[#14110F] text-[#FFF8F0] rounded-lg px-2 py-1 border border-white/10 focus:outline-none focus:border-[#FF6B2C]"
                aria-label="Select City for AI Assistant"
              >
                <option value="All">All Cities</option>
                {availableCities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#26201C] border border-white/10 text-xs">
            <span className="text-[#E8D9C5]/70">Active Engine:</span>
            <span
              className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                activeEngine === 'demo'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
              }`}
            >
              {activeEngine === 'demo' ? 'Demo Mode' : activeEngine}
            </span>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as 'auto' | 'openai' | 'gemini' | 'mistral' | 'demo')}
              className="bg-[#14110F] text-[#FFF8F0] rounded-lg px-2 py-1 border border-white/10 focus:outline-none focus:border-[#FF6B2C]"
              aria-label="Select AI Provider"
            >
              <option value="auto">Auto</option>
              <option value="openai">
                OpenAI {providerStatus?.providers.openai?.configured ? `(${providerStatus.providers.openai.status})` : '(Not Set)'}
              </option>
              <option value="mistral">
                Mistral {providerStatus?.providers.mistral.configured ? `(${providerStatus.providers.mistral.status})` : '(Not Set)'}
              </option>
              <option value="gemini">
                Gemini {providerStatus?.providers.gemini.configured ? `(${providerStatus.providers.gemini.status})` : '(Not Set)'}
              </option>
              <option value="demo">Built-in Demo</option>
            </select>
          </div>

          <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#26201C] border border-white/10">
            <ShoppingBag className="w-4 h-4 text-[#FF6B2C]" />
            <div className="text-xs">
              <div className="text-[#E8D9C5]/70">Live Cart</div>
              <div className="font-bold text-[#FFF8F0]">
                {cart.itemCount} item(s) • {formatINR(cart.total)}
              </div>
            </div>
          </div>
          <Link to="/cart" className="text-sm font-semibold text-[#FF9A70] hover:underline">Preview Cart</Link>
        </div>
      </div>

      <p className="text-xs text-[#E8D9C5]/70">Searches use your saved profile city unless you name another city or explicitly ask for all cities.</p>

      {/* Dynamic Quick Prompts (driven by selected dataset city) */}
      <div className="flex flex-wrap gap-2">
        {dynamicPrompts.map((prompt) => (
          <button
            key={prompt}
            onClick={() => sendCommand(prompt)}
            disabled={sending}
            className="px-3 py-1.5 rounded-full bg-[#26201C] hover:bg-[#FF6B2C]/20 border border-white/10 hover:border-[#FF6B2C]/50 text-xs font-medium text-[#FFF8F0] transition cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chat Panel */}
        <div className="lg:col-span-8 rounded-2xl bg-[#1E1916] border border-white/10 flex flex-col h-[540px] overflow-hidden shadow-2xl">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-3 ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.sender === 'assistant' && (
                  <div className="w-8 h-8 rounded-xl bg-[#FF6B2C]/20 border border-[#FF6B2C]/40 flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4 text-[#FF6B2C]" />
                  </div>
                )}

                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm space-y-3 ${
                    m.sender === 'user'
                      ? 'bg-[#FF6B2C] text-white'
                      : 'bg-[#26201C] border border-white/10 text-[#FFF8F0]'
                  }`}
                >
                  {m.providerUsed && (
                    <div className="text-[10px] uppercase tracking-wider font-semibold text-[#E8D9C5]/50">
                      Engine: {m.providerUsed}
                    </div>
                  )}
                  {m.providerNotice && (
                    <div className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-400/20 rounded-lg px-2.5 py-1">
                      {m.providerNotice}
                    </div>
                  )}
                  <div className="whitespace-pre-line leading-relaxed">
                    {(m.sender === 'assistant' && voiceLanguage === 'te-IN' ? translateTeluguReply(m.text) : m.text).replace(/\*\*/g, '')}
                  </div>
                  {m.sender === 'assistant' && voiceLanguage === 'te-IN' && m.id !== 'welcome' &&
                    <TeluguSpeech text={translateTeluguReply(m.text)} />}

                  {m.requiresOrderConfirmation && m.confirmationId === pendingConfirmationId && cart.items.length > 0 && (
                    <button
                      disabled={sending}
                      onClick={() => void sendCommand('Yes, I confirm', m.confirmationId)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FF6B2C] hover:bg-[#E55214] text-white text-xs font-semibold transition cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {cart.total > 2000 ? 'Acknowledge and confirm' : 'Confirm & Place Order'} ({formatINR(cart.total)})
                    </button>
                  )}

                  {m.traces && m.traces.length > 0 && (
                    <div className="pt-2 border-t border-white/10 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                        <Terminal className="w-3.5 h-3.5" />
                        MCP Tool Calls Executed
                      </div>
                      {m.traces.map((t, idx) => (
                        <div
                          key={`${t.tool}-${idx}`}
                          className="p-2 rounded-lg bg-[#14110F] border border-white/10 text-[11px] font-mono text-[#E8D9C5]/80"
                        >
                          <div className="flex justify-between text-[#FF6B2C] font-semibold">
                            <span>{t.tool}()</span>
                            <span>{t.durationMs}ms</span>
                          </div>
                          <div className="text-[#E8D9C5]/60 truncate">
                            args: {JSON.stringify(t.arguments)}
                          </div>
                          <div className="text-emerald-300/90 mt-0.5">→ {t.resultSummary}</div>
                          <details className="mt-1 text-[#E8D9C5]/70">
                            <summary className="cursor-pointer text-emerald-200/80">Actual MCP result</summary>
                            <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded bg-black/30 p-2 text-[10px]">
                              {JSON.stringify(t.result, null, 2)}
                            </pre>
                          </details>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {m.sender === 'user' && (
                  <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                    <User className="w-4 h-4 text-[#FFF8F0]" />
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <div className="text-xs text-[#E8D9C5]/60 flex items-center gap-2 pl-11">
                <span className="w-2 h-2 rounded-full bg-[#FF6B2C] animate-ping" />
                Executing MCP tools...
              </div>
            )}
          </div>

          <VoiceInput disabled={sending} language={voiceLanguage} onLanguage={setVoiceLanguage} onTranscript={text => setInput(previous => [previous.trim(), text].filter(Boolean).join(' '))} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendCommand(input);
            }}
            className="p-4 border-t border-white/10 bg-[#14110F] flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Try "Add 1 San Marzano Margherita Pizza to my cart"...'
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#26201C] border border-white/10 text-sm text-[#FFF8F0] placeholder:text-[#E8D9C5]/40 focus:outline-none focus:border-[#FF6B2C]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#FF6B2C] hover:bg-[#E55214] disabled:opacity-50 text-white font-semibold text-sm flex items-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </div>

        {/* MCP Integration Info Sidebar */}
        <div className="lg:col-span-4 space-y-4">
          <FoodSuggestions city={selectedCity} />
          <div className="p-5 rounded-2xl bg-[#26201C] border border-white/10 space-y-3">
            <h2 className="text-base font-bold text-[#FFF8F0]">MCP Endpoint</h2>
            <p className="text-xs text-[#E8D9C5]/75 leading-relaxed">
              The authenticated Streamable HTTP endpoint is served by this backend at <code className="text-[#FF6B2C]">/mcp</code> and verified with the MCP TypeScript SDK client.
            </p>
            <div className="grid grid-cols-3 gap-2 text-center text-xs font-semibold">
              <div className="p-2.5 rounded-xl bg-[#14110F] border border-white/10">Streamable HTTP</div>
              <div className="p-2.5 rounded-xl bg-[#14110F] border border-white/10">Bearer auth</div>
              <div className="p-2.5 rounded-xl bg-[#14110F] border border-white/10">SDK tested</div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#26201C] border border-white/10 space-y-2.5">
            <h3 className="text-sm font-bold text-[#FFF8F0]">Registered MCP Tools</h3>
            <ul className="space-y-2 text-xs text-[#E8D9C5]/80">
              <li><code className="text-[#FF6B2C]">search_restaurants</code> — Search & filter restaurants</li>
              <li><code className="text-[#FF6B2C]">search_dishes</code> — Search actual dishes by city and filters</li>
              <li><code className="text-[#FF6B2C]">get_menu</code> — Read a restaurant menu</li>
              <li><code className="text-[#FF6B2C]">add_to_cart</code> — Add a validated dish</li>
              <li><code className="text-[#FF6B2C]">view_cart</code> — Review cart contents</li>
              <li><code className="text-[#FF6B2C]">preview_order</code> — Review checkout details</li>
              <li><code className="text-[#FF6B2C]">place_order</code> — Place a confirmed order</li>
              <li><code className="text-[#FF6B2C]">track_order</code> — Track order status</li>
              <li><code className="text-[#FF6B2C]">cancel_order</code> — Cancel an eligible order</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

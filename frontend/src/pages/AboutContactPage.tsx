import React, { useState } from 'react';
import { Bot, Cpu, Send, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';

export const AboutContactPage: React.FC = () => {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.sendContactMessage({ name, email, subject, message });
      showToast(res.message, 'success');
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send message', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-16">
      {/* About Section */}
      <section className="space-y-6">
        <div className="max-w-3xl space-y-3">
          <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B2C]">
            About Twiggy Genie
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold text-[#FFF8F0]">
            Food Discovery with an MCP Demo
          </h1>
          <p className="text-sm sm:text-base text-[#E8D9C5]/80 leading-relaxed">
            Twiggy Genie exposes an authenticated <strong className="text-[#FFF8F0]">Streamable HTTP MCP endpoint</strong> with structured restaurant, menu, cart, and order tools. It has been exercised using the MCP TypeScript SDK client; individual third-party assistant integrations are not independently verified.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
          <div className="p-6 rounded-2xl bg-[#26201C] border border-white/10 space-y-2">
            <Bot className="w-6 h-6 text-[#FF6B2C]" />
            <h3 className="font-bold text-[#FFF8F0]">Structured MCP Tools</h3>
            <p className="text-xs text-[#E8D9C5]/75 leading-relaxed">
              Zod-validated tool schemas ensure AI models pass exact restaurant IDs, dietary filters, and customization options without ambiguity.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-[#26201C] border border-white/10 space-y-2">
            <ShieldCheck className="w-6 h-6 text-[#FF6B2C]" />
            <h3 className="font-bold text-[#FFF8F0]">Human-in-the-Loop Safety</h3>
            <p className="text-xs text-[#E8D9C5]/75 leading-relaxed">
              No order is ever placed without explicit user confirmation, and Sample/Demo Mode clearly distinguishes simulated orders from live dispatches.
            </p>
          </div>
          <div className="p-6 rounded-2xl bg-[#26201C] border border-white/10 space-y-2">
            <Cpu className="w-6 h-6 text-[#FF6B2C]" />
            <h3 className="font-bold text-[#FFF8F0]">Clean Full-Stack Architecture</h3>
            <p className="text-xs text-[#E8D9C5]/75 leading-relaxed">
              React + TypeScript frontend, Express REST API backend, and authenticated MCP transport with server-side secret isolation.
            </p>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-4">
          <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B2C]">
            Get in Touch
          </span>
          <h2 className="text-2xl font-bold text-[#FFF8F0]">Contact Support</h2>
          <p className="text-sm text-[#E8D9C5]/75 leading-relaxed">
            Have questions about the Twiggy Genie demo? Send us a message using the form.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 p-6 rounded-2xl bg-[#26201C] border border-white/10 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#E8D9C5]/70 mb-1">Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#E8D9C5]/70 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#E8D9C5]/70 mb-1">Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="MCP Integration Question"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#E8D9C5]/70 mb-1">Message</label>
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tell us how we can help..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#FF6B2C] hover:bg-[#E55214] disabled:opacity-50 text-white font-semibold text-sm cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      </section>
    </div>
  );
};

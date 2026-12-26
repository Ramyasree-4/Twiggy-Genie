import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bot, ChefHat, ShieldCheck, Sparkles, UtensilsCrossed } from 'lucide-react';
import { api } from '../api/client';
import { Restaurant } from '../types';
import { RestaurantCard } from '../components/RestaurantCard';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useApp } from '../context/AppContext';

export const HomePage: React.FC = () => {
  const { selectedCity } = useApp();
  const [featured, setFeatured] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getRestaurants({ city: selectedCity })
      .then((res) => setFeatured(res.restaurants.filter((r) => r.featured).slice(0, 3)))
      .catch(() => setFeatured([]))
      .finally(() => setLoading(false));
  }, [selectedCity]);

  return (
    <div className="space-y-24 pb-12">
      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-[#FF6B2C]/20 blur-3xl pointer-events-none" />
        <div className="absolute top-1/3 -right-24 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-6 animate-fade-in-up">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#26201C] border border-[#FF6B2C]/30 text-xs font-semibold text-[#FFF8F0]">
                <Sparkles className="w-3.5 h-3.5 text-[#FF6B2C]" />
                Powered by Model Context Protocol (MCP)
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-[#FFF8F0] leading-[1.1]">
                Your AI Assistant.{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#FF6B2C] to-amber-300">
                  Your Food.
                </span>{' '}
                One Seamless Order.
              </h1>

              <p className="text-base sm:text-lg text-[#E8D9C5]/80 max-w-2xl leading-relaxed">
                Discover dataset restaurants, browse dishes, and try the authenticated MCP demo or order workflow directly in Twiggy Genie.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Link
                  to="/assistant"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#FF6B2C] hover:bg-[#E55214] text-white font-semibold shadow-xl shadow-[#FF6B2C]/25 transition hover:-translate-y-0.5"
                >
                  <Bot className="w-5 h-5" />
                  Get Started with AI
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/restaurants"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#26201C] hover:bg-[#312924] border border-white/15 text-[#FFF8F0] font-semibold transition"
                >
                  <UtensilsCrossed className="w-4 h-4 text-[#FF6B2C]" />
                  Explore Restaurants
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-6 border-t border-white/10 max-w-lg">
                <div>
                  <div className="text-2xl font-bold text-[#FFF8F0]">120</div>
                  <div className="text-xs text-[#E8D9C5]/60">Dataset Restaurants</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-[#FF6B2C]">3,000</div>
                  <div className="text-xs text-[#E8D9C5]/60">Dataset Dishes</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-[#FFF8F0]">6 Cities</div>
                  <div className="text-xs text-[#E8D9C5]/60">Verified Coverage</div>
                </div>
              </div>
            </div>

            {/* Animated Food Showcase */}
            <div className="lg:col-span-5 relative">
              <div className="relative rounded-3xl overflow-hidden border border-white/15 shadow-2xl bg-[#26201C] animate-float-slow">
                <img
                  src="https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1000&q=80"
                  alt="Gourmet dishes on a warm table"
                  className="w-full h-[380px] sm:h-[430px] object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#14110F] via-transparent to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 p-4 rounded-2xl bg-[#14110F]/85 backdrop-blur-md border border-white/10">
                  <div className="flex items-center gap-2 text-xs text-[#FF6B2C] font-semibold mb-1">
                    <Bot className="w-4 h-4" />
                    MCP Command Example
                  </div>
                  <p className="text-sm text-[#FFF8F0] font-medium">
                    &ldquo;Find open South Indian restaurants in Bengaluru and show the menu for Chaat Hub 1.&rdquo;
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How MCP Ordering Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B2C]">
            Built for AI Assistants
          </span>
          <h2 className="text-3xl font-bold text-[#FFF8F0]">
            From Natural Language to a Demo Order
          </h2>
          <p className="text-sm text-[#E8D9C5]/70">
            Every action in Twiggy Genie is backed by structured Model Context Protocol tools.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              icon: Bot,
              title: '1. Use the Assistant Demo',
              desc: 'Try natural-language restaurant and dish searches using the built-in deterministic assistant.',
            },
            {
              icon: ChefHat,
              title: '2. Customize & Manage Cart',
              desc: 'Structured MCP tools fetch menu data, validate cart actions, and calculate totals from dataset prices.',
            },
            {
              icon: ShieldCheck,
              title: '3. Confirm & Track Demo Orders',
              desc: 'Orders require your explicit confirmation and show a simulated status timeline.',
            },
          ].map((step) => (
            <div
              key={step.title}
              className="p-6 rounded-2xl bg-[#26201C] border border-white/10 hover:border-[#FF6B2C]/40 transition space-y-3"
            >
              <div className="w-11 h-11 rounded-xl bg-[#FF6B2C]/15 border border-[#FF6B2C]/30 flex items-center justify-center">
                <step.icon className="w-5 h-5 text-[#FF6B2C]" />
              </div>
              <h3 className="text-lg font-bold text-[#FFF8F0]">{step.title}</h3>
              <p className="text-sm text-[#E8D9C5]/75 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Featured Restaurants */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between mb-8 gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B2C]">
              Handpicked Kitchens
            </span>
            <h2 className="text-3xl font-bold text-[#FFF8F0] mt-1">Featured Restaurants</h2>
          </div>
          <Link
            to="/restaurants"
            className="text-sm font-semibold text-[#FF6B2C] hover:text-[#FFF8F0] transition"
          >
            View All Restaurants →
          </Link>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading featured restaurants..." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {featured.map((r) => (
              <RestaurantCard key={r.id} restaurant={r} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

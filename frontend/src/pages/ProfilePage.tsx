import React, { useEffect, useState } from 'react';
import { Heart, LogOut, Save, ShieldAlert, User } from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { DietProfile, Restaurant } from '../types';
import { RestaurantCard } from '../components/RestaurantCard';

const FALLBACK_CITIES: string[] = [];

export const ProfilePage: React.FC = () => {
  const { user, updateProfile, logout } = useApp();
  const [cities, setCities] = useState<string[]>(FALLBACK_CITIES);
  const [name, setName] = useState('');
  const [defaultAddress, setDefaultAddress] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState<DietProfile>('nonveg');
  const [allergensText, setAllergensText] = useState('');
  const [budget, setBudget] = useState(2000);
  const [saving, setSaving] = useState(false);
  const [allRestaurants, setAllRestaurants] = useState<Restaurant[]>([]);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setDefaultAddress(user.defaultAddress);
      setCity(user.city || 'Bengaluru');
      setDiet(user.diet || 'nonveg');
      setAllergensText((user.allergens || []).join(', '));
      setBudget(user.budget || 2000);
    }
  }, [user]);

  useEffect(() => {
    api
      .getRestaurants()
      .then((res) => {
        setAllRestaurants(res.restaurants);
        if (res.cities && res.cities.length > 0) setCities(res.cities);
      })
      .catch(() => {});
  }, []);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const allergens = allergensText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await updateProfile({
      name,
      defaultAddress,
      city,
      diet,
      allergens,
      budget: Number(budget) || 500,
    });
    setSaving(false);
  };

  const favoriteRestaurants = allRestaurants.filter((r) =>
    user?.favoriteRestaurantIds.includes(r.id)
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B2C]">
            Account & Safety Profile
          </span>
          <h1 className="text-3xl font-bold text-[#FFF8F0] mt-1">Profile, Guardrails & Favorites</h1>
        </div>
        <button
          onClick={() => void logout()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#26201C] border border-white/10 text-xs font-semibold text-rose-300 hover:border-rose-400/50 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-6">
          {/* Profile & Guardrail Form */}
          <form
            onSubmit={handleProfileSave}
            className="p-6 rounded-2xl bg-[#26201C] border border-white/10 space-y-4 h-fit"
          >
            <div className="flex items-center gap-3 pb-3 border-b border-white/10">
              <div className="w-10 h-10 rounded-xl bg-[#FF6B2C]/20 flex items-center justify-center">
                <User className="w-5 h-5 text-[#FF6B2C]" />
              </div>
              <div>
                <h2 className="font-bold text-[#FFF8F0]">Dietary & Delivery Guardrails</h2>
                <p className="text-xs text-[#E8D9C5]/60">Enforced in code on every MCP & UI action</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#E8D9C5]/70 mb-1">Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#E8D9C5]/70 mb-1">Email</label>
                <div className="w-full px-3 py-2 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#E8D9C5]/60">
                  {user?.email}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#E8D9C5]/70 mb-1">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0]"
                >
                  {cities.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#E8D9C5]/70 mb-1">Strict Diet</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as DietProfile)}
                  className="w-full px-3 py-2 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0]"
                >
                  <option value="nonveg">Non-Veg (All)</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#E8D9C5]/70 mb-1">Budget Cap (₹)</label>
                <input
                  type="number"
                  min={50}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#E8D9C5]/70 mb-1 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-[#FF6B2C]" />
                Allergens to Block (comma-separated)
              </label>
              <input
                type="text"
                value={allergensText}
                onChange={(e) => setAllergensText(e.target.value)}
                placeholder="e.g., peanut, dairy, shellfish, gluten"
                className="w-full px-3 py-2 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#E8D9C5]/70 mb-1">
                Default Delivery Address
              </label>
              <input
                type="text"
                required
                value={defaultAddress}
                onChange={(e) => setDefaultAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0]"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-[#FF6B2C] hover:bg-[#E55214] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Profile & Guardrails'}
            </button>
          </form>
        </div>

        {/* Favorites */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center gap-2">
            <Heart className="w-5 h-5 text-[#FF6B2C] fill-[#FF6B2C]" />
            <h2 className="text-xl font-bold text-[#FFF8F0]">Saved Restaurants</h2>
          </div>

          {favoriteRestaurants.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#26201C] border border-white/10 text-sm text-[#E8D9C5]/70">
              You haven&apos;t saved any favorite restaurants yet. Click the heart icon on any restaurant card to save it here.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {favoriteRestaurants.map((r) => (
                <RestaurantCard key={r.id} restaurant={r} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

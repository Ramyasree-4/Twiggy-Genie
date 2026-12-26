import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, Flame, Heart, MapPin, Plus, Search, Star, Utensils } from 'lucide-react';
import { api } from '../api/client';
import { DietaryType, MenuItem, Restaurant } from '../types';
import { useApp } from '../context/AppContext';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { MenuItemModal } from '../components/MenuItemModal';
import { formatINR } from '../utils/currency';

export const RestaurantMenuPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user, toggleFavorite } = useApp();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [dietary, setDietary] = useState<DietaryType | 'all'>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setError(null);

    api
      .getRestaurantMenu(id, { dietary, q: query })
      .then((res) => {
        if (!active) return;
        setRestaurant(res.restaurant);
        setItems(res.items);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load menu');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, dietary, query]);

  if (loading && !restaurant) {
    return <LoadingSpinner label="Loading restaurant menu..." />;
  }

  if (error || !restaurant) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <p className="text-red-300 font-medium">{error || 'Restaurant not found'}</p>
        <Link to="/restaurants" className="inline-block text-sm text-[#FF6B2C] hover:underline">
          ← Back to Restaurants
        </Link>
      </div>
    );
  }

  const isFav = user?.favoriteRestaurantIds.includes(restaurant.id) ?? false;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <Link
        to="/restaurants"
        className="inline-flex items-center gap-2 text-sm text-[#E8D9C5]/70 hover:text-[#FF6B2C] transition"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Restaurants
      </Link>

      {/* Restaurant Banner */}
      <div className="relative rounded-3xl overflow-hidden border border-white/10 bg-[#26201C]">
        {restaurant.image && (
          <div className="h-52 sm:h-64 relative">
            <img
              src={restaurant.image}
              alt={restaurant.name}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#14110F] via-[#14110F]/55 to-transparent" />
          </div>
        )}
        <div className={`p-6 sm:p-8 ${restaurant.image ? '-mt-16 relative' : ''} flex flex-col md:flex-row md:items-end justify-between gap-4`}>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-[#14110F] border border-white/10 text-xs font-mono text-[#E8D9C5]">
                {restaurant.id}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[#FF6B2C] text-white text-xs font-bold">
                {restaurant.cuisine}
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                  restaurant.isOpen
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-red-500/20 text-red-300 border border-red-500/30'
                }`}
              >
                {restaurant.isOpen ? 'Open Now' : 'Currently Closed'}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[#14110F]/80 text-amber-300 text-xs font-semibold flex items-center gap-1">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {restaurant.rating.toFixed(1)}
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold text-[#FFF8F0]">{restaurant.name}</h1>
            <p className="text-sm text-[#E8D9C5]/80 max-w-2xl">{restaurant.description}</p>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#E8D9C5]/70 pt-1">
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#FF6B2C]" /> {restaurant.city || restaurant.address}
              </span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#FF6B2C]" /> Hours: {restaurant.openHours || 'Information not available'}
              </span>
              <span>Price Band: {restaurant.priceRange}</span>
            </div>
          </div>

          <button
            onClick={() => toggleFavorite(restaurant.id)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition cursor-pointer shrink-0 ${
              isFav
                ? 'bg-[#FF6B2C]/15 border-[#FF6B2C] text-[#FF6B2C]'
                : 'bg-[#14110F] border-white/15 text-[#FFF8F0] hover:border-[#FF6B2C]/50'
            }`}
          >
            <Heart className={`w-4 h-4 ${isFav ? 'fill-[#FF6B2C]' : ''}`} />
            {isFav ? 'Saved' : 'Save Restaurant'}
          </button>
        </div>
      </div>

      {/* Menu Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'veg', 'egg', 'non-veg'] as const).map((type) => (
            <button
              key={type}
              onClick={() => setDietary(type)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold border transition cursor-pointer ${
                dietary === type
                  ? 'bg-[#FF6B2C] border-[#FF6B2C] text-white'
                  : 'bg-[#26201C] border-white/10 text-[#E8D9C5]/80 hover:border-white/25'
              }`}
            >
              {type === 'all' ? 'All Dishes' : type === 'veg' ? 'Veg' : type === 'egg' ? 'Eggetarian' : 'Non-Veg'}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#E8D9C5]/50 absolute left-3.5 top-3" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search menu items..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#26201C] border border-white/10 text-sm text-[#FFF8F0] placeholder:text-[#E8D9C5]/40 focus:outline-none focus:border-[#FF6B2C]"
          />
        </div>
      </div>

      {/* Menu Items Grid */}
      {items.length === 0 ? (
        <div className="text-center py-12 rounded-2xl bg-[#26201C] border border-white/10 text-[#E8D9C5]/70">
          No dishes match your selected filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex gap-4 p-4 rounded-2xl bg-[#26201C] border border-white/10 hover:border-[#FF6B2C]/40 transition"
            >
              {item.image ? (
                <img
                  src={item.image}
                  alt={item.name}
                  loading="lazy"
                  className="w-24 h-24 rounded-xl object-cover shrink-0 border border-white/10"
                />
              ) : (
                <div className="w-20 h-20 rounded-xl bg-[#1A1512] border border-white/10 flex flex-col items-center justify-center shrink-0 text-[#FF6B2C]/60">
                  <Utensils className="w-6 h-6" />
                  <span className="text-[10px] font-mono text-[#E8D9C5]/50 mt-1">{item.id}</span>
                </div>
              )}

              <div className="flex-1 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          item.dietary === 'veg'
                            ? 'bg-emerald-400'
                            : item.dietary === 'egg'
                              ? 'bg-amber-400'
                              : 'bg-rose-400'
                        }`}
                        title={item.category}
                      />
                      <h3 className="font-bold text-[#FFF8F0]">{item.name}</h3>
                    </div>
                    <span className="font-bold text-[#FF6B2C] shrink-0">
                      {formatINR(item.price)}
                    </span>
                  </div>
                  <p className="text-xs text-[#E8D9C5]/75 mt-1">{item.description}</p>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#E8D9C5]/60">
                    <span>Prep: {item.prepTimeMinutes} min</span>
                    <span className="flex items-center gap-1">
                      <Flame className="w-3 h-3 text-[#FF6B2C]" /> Spice {item.spiceLevel ?? '-'}/5
                    </span>
                    <span className="flex items-center gap-1">
                      <Star className="w-3 h-3 text-amber-400 fill-amber-400" /> {item.rating.toFixed(1)}
                    </span>
                  </div>

                  <button
                    onClick={() => setSelectedItem(item)}
                    disabled={!item.available || !restaurant.isOpen}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#FF6B2C] hover:bg-[#E55214] disabled:bg-white/10 disabled:text-white/40 text-white text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {!restaurant.isOpen
                      ? 'Closed'
                      : !item.available
                        ? 'Unavailable'
                        : 'Add to Cart'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedItem && (
        <MenuItemModal
          item={selectedItem}
          restaurantOpen={restaurant.isOpen}
          restaurantCity={restaurant.city}
          restaurantName={restaurant.name}
          onClose={() => setSelectedItem(null)}
        />
      )}
    </div>
  );
};

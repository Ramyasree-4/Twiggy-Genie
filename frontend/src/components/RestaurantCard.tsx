import React from 'react';
import { Link } from 'react-router-dom';
import { Clock, Heart, MapPin, Star, UtensilsCrossed } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Restaurant } from '../types';

export const RestaurantCard: React.FC<{ restaurant: Restaurant }> = ({ restaurant }) => {
  const { user, toggleFavorite } = useApp();
  const isFav = user?.favoriteRestaurantIds.includes(restaurant.id) ?? false;

  return (
    <div className="group rounded-2xl bg-[#26201C] border border-white/10 overflow-hidden hover:border-[#FF6B2C]/50 transition-all duration-300 hover:-translate-y-1 shadow-xl flex flex-col">
      <div className="relative h-40 overflow-hidden bg-gradient-to-br from-[#2E241E] via-[#221A15] to-[#14110F] flex items-center justify-center">
        {restaurant.image ? (
          <img
            src={restaurant.image}
            alt={restaurant.name}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-[#FF6B2C]/40 group-hover:text-[#FF6B2C]/70 transition">
            <UtensilsCrossed className="w-10 h-10" />
            <span className="text-[11px] font-mono uppercase tracking-widest text-[#E8D9C5]/40">
              {restaurant.id}
            </span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#14110F]/85 via-transparent to-transparent" />

        <div className="absolute top-3 left-3 flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-semibold backdrop-blur-md ${
              restaurant.isOpen
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                : 'bg-red-500/25 text-red-200 border border-red-400/30'
            }`}
          >
            {restaurant.isOpen ? 'Open Now' : 'Closed'}
          </span>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#14110F]/75 text-[#FFF8F0] backdrop-blur-md border border-white/10">
            {restaurant.priceRange}
          </span>
        </div>

        <button
          onClick={(e) => {
            e.preventDefault();
            toggleFavorite(restaurant.id);
          }}
          className="absolute top-3 right-3 p-2 rounded-full bg-[#14110F]/70 hover:bg-[#14110F] backdrop-blur-md border border-white/10 transition cursor-pointer"
          aria-label={isFav ? 'Remove from favorites' : 'Save to favorites'}
        >
          <Heart
            className={`w-4 h-4 transition ${
              isFav ? 'fill-[#FF6B2C] text-[#FF6B2C]' : 'text-[#FFF8F0]/80'
            }`}
          />
        </button>

        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-[#FFF8F0]">
          <span className="px-2.5 py-1 rounded-lg bg-[#FF6B2C] font-semibold">
            {restaurant.cuisine}
          </span>
          <span className="flex items-center gap-1 bg-[#14110F]/80 px-2.5 py-1 rounded-lg font-medium">
            <Clock className="w-3.5 h-3.5 text-[#FF6B2C]" />
            {restaurant.openHours || 'Hours N/A'}
          </span>
        </div>
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-lg font-bold text-[#FFF8F0] group-hover:text-[#FF6B2C] transition">
              {restaurant.name}
            </h3>
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#1E1916] border border-white/10 text-xs font-semibold text-amber-300 shrink-0">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              {restaurant.rating.toFixed(1)}
            </div>
          </div>
          <p className="text-sm text-[#E8D9C5]/70 mt-1.5 line-clamp-2">
            {restaurant.description}
          </p>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-white/10">
          <span className="text-xs text-[#E8D9C5]/60 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-[#FF6B2C]" />
            {restaurant.city || restaurant.address}
          </span>
          <Link
            to={`/restaurants/${restaurant.id}`}
            className="text-sm font-semibold text-[#FF6B2C] hover:text-[#FFF8F0] transition"
          >
            View Menu →
          </Link>
        </div>
      </div>
    </div>
  );
};

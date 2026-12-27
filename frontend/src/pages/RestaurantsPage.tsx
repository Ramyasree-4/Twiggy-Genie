import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Filter, Search, X } from 'lucide-react';
import { api } from '../api/client';
import { PriceRange, Restaurant } from '../types';
import { RestaurantCard } from '../components/RestaurantCard';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useApp } from '../context/AppContext';

export const RestaurantsPage: React.FC = () => {
  const { availableCities, selectedCity, setSelectedCity, authLoading } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [cuisine, setCuisine] = useState(searchParams.get('cuisine') || 'All');
  const [priceRange, setPriceRange] = useState<PriceRange | ''>('');
  const [maxPrice, setMaxPrice] = useState<string>(searchParams.get('maxPrice') || '');
  const [dietary, setDietary] = useState<string>(searchParams.get('dietary') || 'all');
  const [openOnly, setOpenOnly] = useState(false);

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQuery(searchParams.get('q') || '');
  }, [searchParams]);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getRestaurants({
        q: query,
        cuisine,
        city: selectedCity,
        priceRange,
        openOnly,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        dietary,
      })
      .then((res) => {
        if (!active) return;
        setRestaurants(res.restaurants);
        setCuisines(['All', ...res.cuisines]);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load restaurants');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authLoading, query, cuisine, selectedCity, priceRange, openOnly, maxPrice, dietary]);

  const resetFilters = () => {
    setQuery('');
    setCuisine('All');
    setSelectedCity('All');
    setPriceRange('');
    setMaxPrice('');
    setDietary('all');
    setOpenOnly(false);
    setSearchParams({});
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B2C]">
            Restaurant Discovery
          </span>
          <h1 className="text-3xl font-bold text-[#FFF8F0] mt-1">Explore Dataset Kitchens</h1>
          <p className="text-sm text-[#E8D9C5]/70 mt-1">
            Showing {restaurants.length} restaurant(s) from the official Twiggy Genie dataset.
          </p>
        </div>
        <Link to="/dishes" className="rounded-xl bg-[#FF6B2C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#E55214]">
          Search dishes
        </Link>
      </div>

      {/* Filter Bar */}
      <div className="p-4 rounded-2xl bg-[#26201C] border border-white/10 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))] gap-3 items-center [&>select]:min-w-0 [&>select]:w-full">
          <div className="relative sm:col-span-2 lg:col-span-1 min-w-0">
            <Search className="w-4 h-4 text-[#E8D9C5]/50 absolute left-3.5 top-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by ID (R001), name, city, or cuisine..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0] placeholder:text-[#E8D9C5]/40 focus:outline-none focus:border-[#FF6B2C]"
            />
          </div>

          <select
            value={selectedCity}
            onChange={(e) => setSelectedCity(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0] focus:outline-none focus:border-[#FF6B2C]"
            aria-label="Filter by city"
          >
            <option value="All">All Cities</option>
            {availableCities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0] focus:outline-none focus:border-[#FF6B2C]"
            aria-label="Filter by cuisine"
          >
            {cuisines.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All Cuisines' : c}
              </option>
            ))}
          </select>

          <select
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0] focus:outline-none focus:border-[#FF6B2C]"
            aria-label="Filter by food budget"
          >
            <option value="">Any Budget</option>
            <option value="200">Under ₹200</option>
            <option value="300">Under ₹300</option>
            <option value="500">Under ₹500</option>
            <option value="750">Under ₹750</option>
          </select>

          <select
            value={dietary}
            onChange={(e) => setDietary(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-[#1A1512] border border-white/10 text-sm text-[#FFF8F0] focus:outline-none focus:border-[#FF6B2C]"
            aria-label="Filter by diet"
          >
            <option value="all">All Diets</option>
            <option value="veg">Vegetarian</option>
            <option value="jain">Jain Friendly</option>
            <option value="eggetarian">Eggetarian</option>
            <option value="nonveg">Non-Veg</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-sm text-[#E8D9C5] cursor-pointer">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="accent-[#FF6B2C] w-4 h-4"
            />
            <Filter className="w-3.5 h-3.5 text-[#FF6B2C]" />
            Show Open Restaurants Only
          </label>

          {(query || cuisine !== 'All' || selectedCity !== 'All' || priceRange || maxPrice || dietary !== 'all' || openOnly) && (
            <button
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF6B2C] hover:text-[#FFF8F0] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {/* Results */}
      {loading ? (
        <LoadingSpinner label="Discovering restaurants..." />
      ) : error ? (
        <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-200 text-sm">
          {error}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="text-center py-16 rounded-2xl bg-[#26201C] border border-white/10 space-y-3">
          <p className="text-lg font-semibold text-[#FFF8F0]">No restaurants found</p>
          <p className="text-sm text-[#E8D9C5]/60">Try adjusting your search or filter criteria.</p>
          <button
            onClick={resetFilters}
            className="px-4 py-2 rounded-xl bg-[#FF6B2C] text-white text-sm font-semibold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 auto-rows-fr gap-4 sm:gap-5 [&>*]:min-w-0">
          {restaurants.map((r) => (
            <RestaurantCard key={r.id} restaurant={r} />
          ))}
        </div>
      )}
    </div>
  );
};

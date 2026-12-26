import React, { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { DishSearchResult } from '../types';
import { formatINR } from '../utils/currency';

export const DishSearchPage: React.FC = () => {
  const { user, cart, availableCities, selectedCity, addToCart, loadingCart } = useApp();
  const [city, setCity] = useState(selectedCity !== 'All' ? selectedCity : user?.city || '');
  const [query, setQuery] = useState('');
  const [diet, setDiet] = useState('');
  const [price, setPrice] = useState('');
  const [dishes, setDishes] = useState<DishSearchResult[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const search = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const result = await api.getDishes({ city, q: query.trim(), diet, maxPrice: price ? Number(price) : undefined });
      setDishes(result.dishes);
      setNotice(result.verification_notice || '');
      setSearched(true);
    } catch (err) {
      setDishes([]);
      setError(err instanceof Error ? err.message : 'Could not search dishes.');
    } finally {
      setLoading(false);
    }
  };

  const add = async (dish: DishSearchResult) => {
    const replace = Boolean(cart.restaurantId && cart.restaurantId !== dish.restaurant_id);
    if (replace && !window.confirm('Replace your current cart with this dish?')) return;
    await addToCart({ itemId: dish.dish_id, quantity: 1, activeCity: dish.city, replaceCart: replace });
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div>
        <Link to="/restaurants" className="text-sm text-[#FF9A70] hover:underline">Back to restaurants</Link>
        <h1 className="mt-3 text-3xl font-bold">Find dishes</h1>
        <p className="mt-1 text-sm text-[#E8D9C5]/70">Search open restaurants using your saved safety and budget restrictions.</p>
      </div>
      <form onSubmit={search} className="grid gap-3 rounded-2xl border border-white/10 bg-[#26201C] p-4 sm:grid-cols-2 lg:grid-cols-5">
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Dish name" aria-label="Dish name" className="rounded-xl bg-[#14110F] border border-white/10 px-3 py-2" />
        <select value={city} onChange={e => setCity(e.target.value)} required aria-label="City" className="rounded-xl bg-[#14110F] border border-white/10 px-3 py-2">
          <option value="">Select city</option>
          {availableCities.map(c => <option key={c}>{c}</option>)}
        </select>
        <select value={diet} onChange={e => setDiet(e.target.value)} aria-label="Diet" className="rounded-xl bg-[#14110F] border border-white/10 px-3 py-2">
          <option value="">Profile diet</option><option value="veg">Vegetarian</option><option value="nonveg">Non-vegetarian</option>
          <option value="jain">Jain</option><option value="eggetarian">Eggetarian</option>
        </select>
        <input type="number" min="1" value={price} onChange={e => setPrice(e.target.value)} placeholder="Max price ₹" aria-label="Max price" className="rounded-xl bg-[#14110F] border border-white/10 px-3 py-2" />
        <button disabled={loading} className="rounded-xl bg-[#FF6B2C] px-4 py-2 font-semibold disabled:opacity-50">{loading ? 'Searching…' : 'Search dishes'}</button>
      </form>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {notice && <p role="status" className="text-amber-300">{notice}</p>}
      {searched && !loading && !dishes.length && <p>No matching dishes found.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {dishes.map(dish => (
          <article key={dish.dish_id} className="rounded-2xl border border-white/10 bg-[#26201C] p-5 space-y-3">
            <h2 className="font-bold">{dish.name}</h2>
            <p className="text-xs font-mono text-[#E8D9C5]/60">{dish.dish_id}</p>
            <Link to={`/restaurants/${dish.restaurant_id}`} className="text-sm text-[#FF9A70] hover:underline">{dish.restaurant_name}</Link>
            <p className="text-sm text-[#E8D9C5]/70">{dish.veg_type} · Spice {dish.spice_level}/5 · {formatINR(dish.price)}</p>
            <button disabled={loadingCart} onClick={() => void add(dish)} className="w-full rounded-xl bg-[#FF6B2C] py-2 text-sm font-semibold disabled:opacity-50">Add to cart</button>
          </article>
        ))}
      </div>
    </div>
  );
};

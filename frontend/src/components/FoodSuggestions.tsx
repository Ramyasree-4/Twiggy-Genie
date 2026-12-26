import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { formatINR } from '../utils/currency';

export function FoodSuggestions({ city }: { city: string }) {
  const [weather, setWeather] = useState('live');
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.getSuggestions>> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const requestVersion = useRef(0);
  useEffect(() => { requestVersion.current++; setResult(null); setError(''); setBusy(false);
    return () => { requestVersion.current++; }; }, [city, weather]);
  const load = async () => {
    if (city === 'All') { setError('Select a city to get local suggestions.'); return; }
    const version = ++requestVersion.current;
    setBusy(true); setError(''); setResult(null);
    try { const data = await api.getSuggestions(city, weather); if (version === requestVersion.current) setResult(data); }
    catch (e) { if (version === requestVersion.current) setError(e instanceof Error ? e.message : 'Could not load suggestions.'); }
    finally { if (version === requestVersion.current) setBusy(false); }
  };
  return <section className="rounded-2xl border border-white/10 bg-[#26201C] p-5 space-y-3 text-sm text-[#FFF8F0]">
    <h2 className="font-bold">Time & weather suggestions</h2>
    <p className="text-xs text-[#E8D9C5]/75">Find open, profile-compatible dishes for the current meal in {city}. Live weather uses Open-Meteo.</p>
    <select value={weather} onChange={e => { setWeather(e.target.value); setResult(null); }} aria-label="Weather condition" className="rounded bg-[#14110F] p-2 border border-white/10">
      <option value="live">Live weather</option><option value="clear">Clear</option><option value="hot">Hot</option><option value="rain">Rainy</option><option value="cold">Cold</option>
    </select>
    <button type="button" disabled={busy} onClick={() => void load()} className="rounded bg-[#FF6B2C] px-3 py-2 font-semibold text-white">{busy ? 'Loading…' : 'Get suggestions'}</button>
    {error && <p role="alert">{error}</p>}
    {result && <div className="space-y-2"><p className="text-xs">{result.period} · {result.weather ?? 'weather unavailable; time only'} · {result.weather_source}</p>
      {result.dishes.length === 0 && <p>No dishes can be verified eligible under your saved restrictions.</p>}
      {result.dishes.map(d => <Link key={d.dish_id} to={`/restaurants/${d.restaurant_id}`} className="block rounded bg-[#14110F] p-2 hover:text-[#FF9A70]">
        {d.name} · {formatINR(d.price)}<span className="block text-xs text-[#E8D9C5]/70">{d.restaurant_name}</span></Link>)}
    </div>}
  </section>;
}

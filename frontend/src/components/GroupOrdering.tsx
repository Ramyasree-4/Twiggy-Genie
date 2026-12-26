import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { CartSummary, GroupShare } from '../types';
import { formatINR } from '../utils/currency';

export function GroupOrdering({ cart, userId }: { cart: CartSummary; userId?: string }) {
  const [open, setOpen] = useState(false);
  const [names, setNames] = useState(['Me', 'Guest 1']);
  const [units, setUnits] = useState<Record<string, number[]>>({});
  const [shares, setShares] = useState<GroupShare[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const signature = JSON.stringify(cart.items.map(i => [i.cartItemId, i.quantity, i.unitPrice]));
  useEffect(() => {
    let active = true;
    setShares([]); setMessage(''); setNames(['Me', 'Guest 1']); setUnits({}); setOpen(false);
    if (userId && cart.items.length) void api.getGroupPlan().then(({ plan, shares: saved }) => {
      if (!active || !plan) return;
      setNames(plan.participants);
      setUnits(Object.fromEntries(Object.entries(plan.allocations).map(([id, people]) => [id, people.map(n => plan.participants.indexOf(n))])));
      setShares(saved); setOpen(true);
    }).catch(() => {});
    return () => { active = false; };
  // The signature represents the cart quantities and prices used by the plan.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, userId]);
  const save = async () => {
    setBusy(true); setMessage('');
    try {
      const participants = names.map(n => n.trim());
      const allocations = Object.fromEntries(cart.items.map(i => [i.cartItemId,
        Array.from({ length: i.quantity }, (_, k) => participants[units[i.cartItemId]?.[k] ?? 0])]));
      const result = await api.saveGroupPlan({ participants, allocations });
      setNames(participants); setShares(result.shares); setMessage('Group split saved. One account pays for the order.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not save split.'); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api.removeGroupPlan(); setShares([]); setOpen(false); setMessage(''); setNames(['Me', 'Guest 1']); setUnits({}); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not remove split.'); }
    finally { setBusy(false); }
  };
  return <section className="rounded-2xl border border-white/10 bg-[#26201C] p-5 space-y-3">
    <button type="button" onClick={() => setOpen(!open)} className="font-semibold text-[#FF9A70]">{open ? 'Hide group ordering' : 'Group ordering'}</button>
    {open && <div className="space-y-3 text-sm text-[#FFF8F0]">
      <p>Assign each item to a person. The signed-in host places and pays for one order. Dietary and allergy rules apply to the host’s entire cart.</p>
      <p className="text-xs text-[#E8D9C5]/70">Save your changes before checkout. Cart edits clear the saved split.</p>
      {names.map((name, i) => <label key={i} className="block">Participant {i + 1}
        <input value={name} maxLength={40} onChange={e => { setNames(names.map((n, k) => k === i ? e.target.value : n)); setShares([]); setMessage(''); }} className="ml-2 rounded bg-[#14110F] p-1 border border-white/10" />
      </label>)}
      {names.length < 12 && <button type="button" onClick={() => { setNames([...names, `Guest ${names.length}`]); setShares([]); }}>+ Add participant</button>}
      {names.length > 2 && <button type="button" className="ml-3" onClick={() => {
        const removed = names.length - 1; setNames(names.slice(0, -1));
        setUnits(Object.fromEntries(Object.entries(units).map(([id, assigned]) => [id, assigned.map(i => i === removed ? 0 : i)]))); setShares([]);
      }}>Remove last participant</button>}
      {cart.items.map(item => <div key={item.cartItemId} className="space-y-1"><p className="font-semibold">{item.name}</p>
        {Array.from({ length: item.quantity }, (_, k) => <label key={k} className="flex gap-2 items-center">Unit {k + 1}
          <select value={units[item.cartItemId]?.[k] ?? 0} onChange={e => {
            const next = Array.from({ length: item.quantity }, (_, j) => units[item.cartItemId]?.[j] ?? 0);
            next[k] = Number(e.target.value); setUnits({ ...units, [item.cartItemId]: next }); setShares([]); setMessage('');
          }} className="rounded bg-[#14110F] p-1">{names.map((n, j) => <option key={j} value={j}>{n || `Participant ${j + 1}`}</option>)}</select>
        </label>)}
      </div>)}
      <div className="flex gap-4"><button type="button" disabled={busy} onClick={() => void save()} className="text-[#FF9A70] font-semibold">Save split</button>
        <button type="button" disabled={busy} onClick={() => void remove()}>Remove split</button></div>
      {shares.map(s => <p key={s.name}>{s.name} · {formatINR(s.amount)}</p>)}
      {message && <p role="status">{message}</p>}
    </div>}
  </section>;
}

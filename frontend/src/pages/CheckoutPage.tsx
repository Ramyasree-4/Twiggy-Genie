import React, { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock3, LoaderCircle, MapPin, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { Order, OrderPreview } from '../types';
import { formatINR } from '../utils/currency';

export const CheckoutPage: React.FC = () => {
  const { cart, user, setCartState, placeConfirmedOrder } = useApp();
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [addressMode, setAddressMode] = useState<'saved' | 'custom'>('custom');
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Demo Card (•••• 4242)');
  const [notes, setNotes] = useState('');
  const [largeOrderAcknowledged, setLargeOrderAcknowledged] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const addressEdited = useRef(false);
  const previewRequest = useRef<Promise<void> | null>(null);

  const loadPreview = useCallback(() => {
    if (previewRequest.current) return previewRequest.current;
    const request = (async () => {
    setLoading(true);
    setError('');
    try {
      const currentCart = await api.getCart();
      setCartState(currentCart);
      if (currentCart.items.length === 0) {
        setPreview(null);
        return;
      }

      const nextPreview = await api.previewOrder();
      if (!Number.isFinite(Date.parse(nextPreview.expires_at))) {
        throw new Error('The server returned an invalid order preview expiry.');
      }
      setPreview(nextPreview);
      setLargeOrderAcknowledged(false);

      if (!addressEdited.current) {
        const savedAddress = nextPreview.delivery_address || '';
        if (savedAddress) {
          setAddressMode('saved');
          setAddress(savedAddress);
        } else {
          setAddressMode('custom');
          setAddress('');
        }
      }
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Could not create an order preview.');
    } finally {
      setLoading(false);
    }
    })();
    previewRequest.current = request;
    void request.finally(() => { previewRequest.current = null; });
    return request;
  }, [setCartState, user?.defaultAddress]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  useEffect(() => {
    if (!preview) {
      setRemainingSeconds(0);
      return;
    }
    const expiresAt = Date.parse(preview.expires_at);
    const updateRemaining = () => {
      setRemainingSeconds(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [preview]);

  const savedAddressMatchesCity = Boolean(
    preview?.delivery_address
  );
  const isExpired = !preview || remainingSeconds <= 0;
  const cartChanged = Boolean(preview && JSON.stringify(preview.items.map(i => [i.cartItemId, i.quantity, i.unitPrice])) !==
    JSON.stringify(cart.items.map(i => [i.cartItemId, i.quantity, i.unitPrice])));
  const canPlace =
    Boolean(preview) &&
    !isExpired &&
    !cartChanged &&
    address.trim().length >= 3 &&
    (!preview?.needs_large_order_ack || largeOrderAcknowledged);

  const handleAddressMode = (mode: 'saved' | 'custom') => {
    addressEdited.current = true;
    setAddressMode(mode);
    setAddress(mode === 'saved' ? user?.defaultAddress || '' : '');
  };

  const handlePlaceOrder = async (event: FormEvent) => {
    event.preventDefault();
    if (!preview || isExpired || !canPlace) return;

    setSubmitting(true);
    setError('');
    try {
      const order = await placeConfirmedOrder({
        confirmationId: preview.confirmation_id,
        deliveryAddress: address.trim(),
        paymentMethod,
        notes: notes.trim() || undefined,
        acknowledgeLargeOrder: largeOrderAcknowledged,
      });
      if (!order) {
        setError('The order was not placed. Refresh the preview and try again.');
        return;
      }
      setPlacedOrder(order);
      setPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not place the order.');
    } finally {
      setSubmitting(false);
    }
  };

  if (placedOrder) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="rounded-2xl border border-emerald-400/25 bg-[#26201C] p-6 sm:p-9 text-center space-y-4">
          <CheckCircle2 className="w-14 h-14 mx-auto text-emerald-400" />
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">Order confirmed</p>
          <h1 className="text-3xl font-bold text-[#FFF8F0]">Thank you, {user?.name || 'there'}!</h1>
          <p className="text-sm text-[#E8D9C5]/70">
            Order <span className="font-mono font-semibold text-[#FFF8F0]">{placedOrder.orderId}</span> from {placedOrder.restaurantName} is confirmed.
          </p>
          <div className="rounded-xl border border-white/10 bg-[#14110F] p-4 text-sm">
            <div className="mb-2 flex justify-between text-[#E8D9C5]/70">
              <span>Order status</span><span>{placedOrder.status}</span>
            </div>
            <div className="flex justify-between text-[#E8D9C5]/70">
              <span>Estimated delivery</span><span>{placedOrder.estimatedDelivery}</span>
            </div>
            <div className="mt-2 flex justify-between font-semibold text-[#FFF8F0]">
              <span>Order total</span><span className="text-[#FF6B2C]">{formatINR(placedOrder.total)}</span>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            <Link
              to="/orders"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF6B2C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E55214]"
            >
              Track in Orders
            </Link>
            <Link
              to="/restaurants"
              className="inline-flex items-center justify-center rounded-xl border border-white/10 px-5 py-2.5 text-sm font-semibold text-[#E8D9C5] hover:bg-white/5"
            >
              Continue browsing
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center text-sm text-[#E8D9C5]/70">
        <LoaderCircle className="w-7 h-7 mx-auto mb-3 animate-spin text-[#FF6B2C]" />
        Preparing your secure order preview…
      </div>
    );
  }

  if (!preview && cart.items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="rounded-2xl border border-white/10 bg-[#26201C] p-8 text-center space-y-4">
          <h1 className="text-2xl font-bold text-[#FFF8F0]">Nothing to check out yet</h1>
          <p className="text-sm text-[#E8D9C5]/70">Add an item to your cart before previewing an order.</p>
          <Link to="/restaurants" className="inline-flex rounded-xl bg-[#FF6B2C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E55214]">
            Explore restaurants
          </Link>
        </div>
      </div>
    );
  }

  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = String(remainingSeconds % 60).padStart(2, '0');

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
      <div>
        <Link to="/cart" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E8D9C5]/70 hover:text-[#FFF8F0]">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to cart
        </Link>
        <div className="mt-4 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#FF6B2C]/15 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-[#FF6B2C]" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-[#FFF8F0]">Checkout & Order Preview</h1>
            <p className="text-sm text-[#E8D9C5]/65 mt-0.5">Review all details before confirming your order.</p>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <span>{error}</span>
          <button type="button" onClick={() => void loadPreview()} className="shrink-0 rounded-lg border border-rose-300/30 px-3 py-1.5 text-xs font-semibold hover:bg-rose-400/10">
            Refresh preview
          </button>
        </div>
      )}

      {preview && (
        <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl border border-white/10 bg-[#26201C] p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 mt-0.5 text-[#FF6B2C]" />
                <div className="flex-1">
                  <h2 className="font-semibold text-[#FFF8F0]">Delivery address</h2>
                  <p className="mt-1 text-xs text-[#E8D9C5]/60">This order will be delivered in {preview.transaction_city}.</p>
                </div>
              </div>
              <label className="block text-xs font-semibold text-[#E8D9C5]/70" htmlFor="delivery-address-choice">
                Choose an address
              </label>
              <select
                id="delivery-address-choice"
                value={addressMode}
                onChange={(event) => handleAddressMode(event.target.value as 'saved' | 'custom')}
                className="w-full rounded-xl border border-white/10 bg-[#14110F] px-3 py-2.5 text-sm text-[#FFF8F0] focus:border-[#FF6B2C] focus:outline-none"
              >
                {savedAddressMatchesCity && (
                  <option value="saved">Saved address — {user?.defaultAddress}</option>
                )}
                <option value="custom">Enter a different address</option>
              </select>
              {addressMode === 'saved' && savedAddressMatchesCity ? (
                <div className="rounded-xl border border-white/10 bg-[#14110F] px-3 py-3 text-sm text-[#FFF8F0]">
                  {address}
                </div>
              ) : (
                <textarea
                  id="delivery-address"
                  required
                  minLength={3}
                  maxLength={300}
                  rows={3}
                  value={address}
                  onChange={(event) => {
                    addressEdited.current = true;
                    setAddress(event.target.value);
                  }}
                  placeholder={`Enter your delivery locality, city, state and PIN if available`}
                  className="w-full resize-y rounded-xl border border-white/10 bg-[#14110F] px-3 py-2.5 text-sm text-[#FFF8F0] placeholder:text-[#E8D9C5]/40 focus:border-[#FF6B2C] focus:outline-none"
                />
              )}
              <p className="text-[11px] text-[#E8D9C5]/50">
                Your locality must be verified for {preview.transaction_city}. Include the city, state and PIN if available.
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#26201C] p-5 sm:p-6 space-y-4">
              <h2 className="font-semibold text-[#FFF8F0]">Payment & delivery notes</h2>
              <div>
                <label htmlFor="payment-method" className="mb-1.5 block text-xs font-semibold text-[#E8D9C5]/70">Payment method</label>
                <select
                  id="payment-method"
                  value={paymentMethod}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#14110F] px-3 py-2.5 text-sm text-[#FFF8F0] focus:border-[#FF6B2C] focus:outline-none"
                >
                  <option>Demo Card (•••• 4242)</option>
                  <option>Demo Apple Pay</option>
                  <option>Cash on Delivery (Demo)</option>
                </select>
              </div>
              <div>
                <label htmlFor="delivery-notes" className="mb-1.5 block text-xs font-semibold text-[#E8D9C5]/70">Delivery notes (optional)</label>
                <textarea
                  id="delivery-notes"
                  rows={2}
                  maxLength={300}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Gate, floor, or drop-off instructions"
                  className="w-full resize-y rounded-xl border border-white/10 bg-[#14110F] px-3 py-2.5 text-sm text-[#FFF8F0] placeholder:text-[#E8D9C5]/40 focus:border-[#FF6B2C] focus:outline-none"
                />
              </div>
            </div>
          </section>

          <aside className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#26201C] p-5 sm:p-6 space-y-4 lg:sticky lg:top-24">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#E8D9C5]/55">Restaurant</p>
                <h2 className="mt-1 font-semibold text-[#FFF8F0]">{preview.restaurantName}</h2>
                <p className="text-xs text-[#E8D9C5]/60">{preview.restaurantId} • {preview.transaction_city}</p>
              </div>
              <div className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${isExpired ? 'bg-rose-500/10 text-rose-200' : 'bg-[#FF6B2C]/10 text-[#FF9A70]'}`}>
                <Clock3 className="w-3.5 h-3.5" />
                {isExpired ? 'Preview expired' : `Expires in ${minutes}:${seconds}`}
              </div>
            </div>

            <div className="space-y-3">
              {preview.items.map((item) => (
                <div key={item.cartItemId} className="flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[#FFF8F0]">{item.quantity}× {item.name}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#E8D9C5]/50">{item.itemId} • {formatINR(item.unitPrice)} each</p>
                  </div>
                  <span className="shrink-0 text-[#E8D9C5]/80">{formatINR(item.lineTotal)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-white/10 pt-3 text-sm">
              <div className="flex justify-between text-[#E8D9C5]/75"><span>Subtotal</span><span>{formatINR(preview.subtotal)}</span></div>
              <div className="flex justify-between text-[#E8D9C5]/75"><span>Delivery fee</span><span>{formatINR(preview.deliveryFee)}</span></div>
              {preview.tax > 0 && <div className="flex justify-between text-[#E8D9C5]/75"><span>Tax</span><span>{formatINR(preview.tax)}</span></div>}
              <div className="flex justify-between border-t border-white/10 pt-3 text-base font-bold text-[#FFF8F0]">
                <span>Grand total</span><span className="text-[#FF6B2C]">{formatINR(preview.total)}</span>
              </div>
                {preview.groupShares && <div className="space-y-1 border-t border-white/10 pt-3">
                  <p className="font-semibold">Group split · host pays</p>
                  {preview.groupShares.map(s => <div key={s.name} className="flex justify-between"><span>{s.name}</span><span>{formatINR(s.amount)}</span></div>)}
                </div>}
            </div>

            {preview.needs_large_order_ack && (
              <label className="flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100">
                <input
                  type="checkbox"
                  checked={largeOrderAcknowledged}
                  onChange={(event) => setLargeOrderAcknowledged(event.target.checked)}
                  className="mt-0.5 accent-[#FF6B2C]"
                />
                I acknowledge this order exceeds ₹2,000.
              </label>
            )}

            <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-[#14110F]/70 p-3 text-[11px] leading-relaxed text-[#E8D9C5]/60">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#FF6B2C]" />
              Opening this preview does not place an order. The order is submitted only when you choose “Confirm & Place Order”.
            </div>

            <button
              type="submit"
              disabled={!canPlace || submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF6B2C] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-[#FF6B2C]/20 transition hover:bg-[#E55214] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? <LoaderCircle className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {submitting ? 'Placing order…' : `Confirm & Place Order • ${formatINR(preview.total)}`}
            </button>
            {isExpired && (
              <button
                type="button"
                onClick={() => void loadPreview()}
                className="w-full rounded-xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-[#E8D9C5] hover:bg-white/5"
              >
                Refresh expired preview
              </button>
            )}
            {cartChanged && (
              <div className="space-y-2 text-sm text-amber-200">
                <p>Your cart changed. Refresh the preview before confirming.</p>
                <button type="button" onClick={() => void loadPreview()} className="rounded-lg border border-white/20 px-3 py-2">Refresh preview</button>
              </div>
            )}
          </aside>
        </form>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, MapPin, ShieldCheck, X } from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { OrderPreview } from '../types';
import { formatINR } from '../utils/currency';

export const OrderReviewModal: React.FC = () => {
  const { cart, user, demoMode, isReviewOpen, setReviewOpen, placeConfirmedOrder } = useApp();
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [largeOrderAcknowledged, setLargeOrderAcknowledged] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [address, setAddress] = useState(user?.defaultAddress || '');
  const [paymentMethod, setPaymentMethod] = useState('Demo Card (•••• 4242)');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  const targetCity = preview?.transaction_city || cart.restaurantCity || user?.city || '';
  const defaultMatchesCity = Boolean(user?.defaultAddress && (!targetCity || user.city === targetCity));

  useEffect(() => {
    if (!isReviewOpen) {
      setPreview(null);
      setPreviewError('');
      return;
    }
    let active = true;
    setPreviewLoading(true);
    setPreviewError('');
    api.previewOrder()
      .then((result) => {
        if (!active) return;
        setPreview(result);
        setLargeOrderAcknowledged(false);
      })
      .catch((err) => {
        if (!active) return;
        setPreview(null);
        setPreviewError(err instanceof Error ? err.message : 'Could not preview your order.');
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isReviewOpen, cart]);

  useEffect(() => {
    if (defaultMatchesCity && user?.defaultAddress) {
      setAddress(user.defaultAddress);
    } else {
      setAddress('');
    }
  }, [user?.defaultAddress, targetCity, defaultMatchesCity]);

  useEffect(() => {
    if (!preview) {
      setRemainingSeconds(0);
      return;
    }
    const expiresAt = Date.parse(preview.expires_at);
    const updateRemaining = () => setRemainingSeconds(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [preview]);

  if (!isReviewOpen) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !preview ||
      Date.parse(preview.expires_at) <= Date.now() ||
      !address.trim() ||
      (preview.needs_large_order_ack && !largeOrderAcknowledged)
    ) return;
    setSubmitting(true);
    try {
      const order = await placeConfirmedOrder({
        confirmationId: preview.confirmation_id,
        deliveryAddress: address,
        paymentMethod,
        notes,
        acknowledgeLargeOrder: largeOrderAcknowledged,
      });
      if (order) navigate('/orders');
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Could not place the order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <form
        onSubmit={handleConfirm}
        className="w-full max-w-lg rounded-2xl bg-[#1E1916] border border-white/15 overflow-hidden shadow-2xl"
      >
        <div className="p-5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#FF6B2C]" />
            <h2 className="text-lg font-bold text-[#FFF8F0]">Review & Confirm Order</h2>
          </div>
          <button
            type="button"
            onClick={() => setReviewOpen(false)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-[#E8D9C5]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {previewLoading && (
            <div className="rounded-xl border border-white/10 bg-[#26201C] p-4 text-sm text-[#E8D9C5]/70">
              Creating your secure order preview…
            </div>
          )}
          {previewError && (
            <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {previewError}
              <button
                type="button"
                onClick={() => {
                  setPreviewError('');
                  setPreviewLoading(true);
                  void api.previewOrder()
                    .then((result) => {
                      setPreview(result);
                      setLargeOrderAcknowledged(false);
                    })
                    .catch((err) => setPreviewError(err instanceof Error ? err.message : 'Could not preview your order.'))
                    .finally(() => setPreviewLoading(false));
                }}
                className="ml-2 underline"
              >
                Try again
              </button>
            </div>
          )}
          {demoMode && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/15 border border-amber-400/30 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Sample / Demo Mode:</strong> No real payment is charged and no live restaurant dispatch occurs. A simulated order ID will be generated for tracking.
              </span>
            </div>
          )}

          {targetCity && !defaultMatchesCity && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FF6B2C]/15 border border-[#FF6B2C]/40 text-xs text-[#FFF8F0]">
              <MapPin className="w-4 h-4 text-[#FF6B2C] shrink-0 mt-0.5" />
              <span>
                <strong>Transaction City: {targetCity}.</strong> Your saved profile address is in {user?.city || 'another city'} (unchanged). Please enter a valid <strong>{targetCity}</strong> delivery address.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#E8D9C5]/70 mb-1.5">
              Delivery Address {targetCity ? `(${targetCity})` : ''}
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-[#FF6B2C] absolute left-3 top-3" />
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={targetCity ? `Enter a valid ${targetCity} delivery address...` : 'Enter delivery address...'}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#26201C] border border-white/10 text-sm text-[#FFF8F0] placeholder:text-[#E8D9C5]/40 focus:outline-none focus:border-[#FF6B2C]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#E8D9C5]/70 mb-1.5">
              Payment Method
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#26201C] border border-white/10 text-sm text-[#FFF8F0] focus:outline-none focus:border-[#FF6B2C]"
            >
              <option value="Demo Card (•••• 4242)">Demo Card (•••• 4242)</option>
              <option value="Demo Apple Pay">Demo Apple Pay</option>
              <option value="Cash on Delivery (Demo)">Cash on Delivery (Demo)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#E8D9C5]/70 mb-1.5">
              Delivery Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ring doorbell, leave at front desk..."
              className="w-full px-3 py-2 rounded-xl bg-[#26201C] border border-white/10 text-sm text-[#FFF8F0] placeholder:text-[#E8D9C5]/40 focus:outline-none focus:border-[#FF6B2C]"
            />
          </div>

          <div className="p-4 rounded-xl bg-[#26201C] border border-white/10 space-y-2 text-sm">
            <div className="font-semibold text-[#FFF8F0] pb-1 border-b border-white/10">
              {preview?.restaurantName || cart.restaurantName} ({preview?.itemCount ?? cart.itemCount} items)
            </div>
            {(preview?.items || cart.items).map((item) => (
              <div key={item.cartItemId} className="flex justify-between text-xs text-[#E8D9C5]/80">
                <span>{item.quantity}× {item.name} <span className="font-mono text-[#E8D9C5]/45">({item.itemId})</span></span>
                <span>{formatINR(item.unitPrice)} each · {formatINR(item.lineTotal)}</span>
              </div>
            ))}
            <div className="flex justify-between text-xs text-[#E8D9C5]/70 pt-1">
              <span>Subtotal</span><span>{formatINR(preview?.subtotal ?? cart.subtotal)}</span>
            </div>
            <div className="flex justify-between text-xs text-[#E8D9C5]/70">
              <span>Delivery fee</span><span>{formatINR(preview?.deliveryFee ?? cart.deliveryFee)}</span>
            </div>
            <div className="flex justify-between text-base font-bold text-[#FFF8F0] pt-2 border-t border-white/10">
              <span>Total</span>
              <span className="text-[#FF6B2C]">{formatINR(preview?.total ?? cart.total)}</span>
            </div>
          </div>
          {preview?.needs_large_order_ack && (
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
          {preview && (
            <p className="text-[11px] text-[#E8D9C5]/55">
              Preview expires in {Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, '0')}. Refresh it if it expires.
            </p>
          )}
          {preview && remainingSeconds <= 0 && (
            <button
              type="button"
              onClick={() => {
                setPreviewLoading(true);
                setPreviewError('');
                void api.previewOrder()
                  .then((result) => {
                    setPreview(result);
                    setLargeOrderAcknowledged(false);
                  })
                  .catch((err) => setPreviewError(err instanceof Error ? err.message : 'Could not preview your order.'))
                  .finally(() => setPreviewLoading(false));
              }}
              disabled={previewLoading}
              className="w-full rounded-xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-[#E8D9C5] hover:bg-white/5 disabled:opacity-50"
            >
              Refresh expired preview
            </button>
          )}
        </div>

        <div className="p-4 border-t border-white/10 bg-[#14110F] flex gap-3">
          <button
            type="button"
            onClick={() => setReviewOpen(false)}
            className="px-4 py-2.5 rounded-xl bg-[#26201C] hover:bg-white/10 text-sm font-medium text-[#E8D9C5] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={
              submitting ||
              previewLoading ||
              !preview ||
              remainingSeconds <= 0 ||
              !address.trim() ||
              Boolean(preview?.needs_large_order_ack && !largeOrderAcknowledged)
            }
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#FF6B2C] hover:bg-[#E55214] disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting ? 'Placing Order...' : `Confirm & Place Order • ${formatINR(preview?.total ?? cart.total)}`}
          </button>
        </div>
      </form>
    </div>
  );
};

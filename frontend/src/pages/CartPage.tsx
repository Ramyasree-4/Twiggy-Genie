import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, LoaderCircle, MapPin, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { formatINR } from '../utils/currency';
import { GroupOrdering } from '../components/GroupOrdering';

export const CartPage: React.FC = () => {
  const { cart, user, setCartState, clearCart, loadingCart, updateCartQuantity, removeCartItem } = useApp();
  const [loading, setLoading] = useState(true);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadCart = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setCartState(await api.getCart());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your cart.');
    } finally {
      setLoading(false);
    }
  }, [setCartState]);

  useEffect(() => {
    void loadCart();
  }, [loadCart]);

  const updateQuantity = async (cartItemId: string, quantity: number) => {
    const confirmLargeQuantity = quantity > 10;
    if (confirmLargeQuantity && !window.confirm('This quantity is unusually large. Continue with this change?')) {
      return;
    }
    setBusyItemId(cartItemId);
    setError('');
    try {
      await updateCartQuantity(cartItemId, quantity, confirmLargeQuantity);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this item.');
    } finally {
      setBusyItemId(null);
    }
  };

  const removeItem = async (cartItemId: string) => {
    setBusyItemId(cartItemId);
    setError('');
    try {
      await removeCartItem(cartItemId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove this item.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleClearCart = async () => {
    if (!window.confirm('Clear all items from your cart?')) return;
    setError('');
    try {
      await clearCart();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear your cart.');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <Link
            to="/restaurants"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E8D9C5]/70 hover:text-[#FFF8F0]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Continue browsing
          </Link>
          <div className="mt-4 flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#FF6B2C]/15 flex items-center justify-center">
              <ShoppingBag className="w-5 h-5 text-[#FF6B2C]" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-[#FFF8F0]">Preview Cart</h1>
              <p className="text-sm text-[#E8D9C5]/65 mt-0.5">
                Review your items before checkout.
              </p>
            </div>
          </div>
        </div>
        {!loading && cart.items.length > 0 && (
          <div className="text-sm text-[#E8D9C5]/70">
            {cart.itemCount} item{cart.itemCount === 1 ? '' : 's'}
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadCart()}
            className="shrink-0 rounded-lg border border-rose-300/30 px-3 py-1.5 text-xs font-semibold hover:bg-rose-400/10"
          >
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-white/10 bg-[#26201C] py-16 text-center text-sm text-[#E8D9C5]/70">
          <LoaderCircle className="w-6 h-6 mx-auto mb-3 animate-spin text-[#FF6B2C]" />
          Loading your cart…
        </div>
      ) : cart.items.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#26201C] px-5 py-16 text-center space-y-3">
          <ShoppingBag className="w-10 h-10 mx-auto text-[#FF6B2C]/70" />
          <h2 className="text-lg font-semibold text-[#FFF8F0]">Your cart is empty</h2>
          <p className="text-sm text-[#E8D9C5]/65">
            Choose a dish from a restaurant to start an order.
          </p>
          <Link
            to="/restaurants"
            className="inline-flex items-center justify-center rounded-xl bg-[#FF6B2C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#E55214]"
          >
            Explore restaurants
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-8 space-y-4">
            <div className="rounded-2xl border border-white/10 bg-[#26201C] p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#E8D9C5]/55">
                    One restaurant per cart
                  </p>
                  <p className="mt-1 font-semibold text-[#FFF8F0]">{cart.restaurantName}</p>
                </div>
                <div className="text-xs text-[#E8D9C5]/60">
                  {cart.restaurantId} {cart.restaurantCity ? `• ${cart.restaurantCity}` : ''}
                </div>
              </div>
            </div>

            {cart.items.map((item) => (
              <article
                key={item.cartItemId}
                className="rounded-2xl border border-white/10 bg-[#26201C] p-4 sm:p-5"
              >
                <div className="flex flex-col sm:flex-row gap-4">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.name}
                      className="h-20 w-20 rounded-xl border border-white/10 object-cover"
                    />
                  ) : (
                    <div className="h-20 w-20 shrink-0 rounded-xl bg-[#1A1512] flex items-center justify-center font-mono text-xs text-[#FF6B2C]">
                      {item.itemId}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="font-semibold text-[#FFF8F0]">{item.name}</h2>
                        <p className="mt-0.5 font-mono text-xs text-[#E8D9C5]/55">{item.itemId}</p>
                        <p className="mt-1 text-xs text-[#E8D9C5]/70">
                          {item.restaurantName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void removeItem(item.cartItemId)}
                        disabled={busyItemId !== null}
                        aria-label={`Remove ${item.name}`}
                        className="rounded-lg p-2 text-[#E8D9C5]/60 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50"
                      >
                        {busyItemId === item.cartItemId
                          ? <LoaderCircle className="w-4 h-4 animate-spin" />
                          : <Trash2 className="w-4 h-4" />}
                      </button>
                    </div>

                    {item.customizations.notes && (
                      <p className="mt-1 text-xs italic text-[#E8D9C5]/55">
                        Note: {item.customizations.notes}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <p className="text-[11px] text-[#E8D9C5]/55">Unit price</p>
                        <p className="mt-0.5 text-sm text-[#FFF8F0]">{formatINR(item.unitPrice)}</p>
                      </div>
                      <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#14110F] p-1">
                        <button
                          type="button"
                          onClick={() => void updateQuantity(item.cartItemId, item.quantity - 1)}
                          disabled={busyItemId !== null || item.quantity <= 1}
                          aria-label={`Decrease ${item.name} quantity`}
                          className="rounded-lg p-1.5 text-[#FFF8F0] hover:text-[#FF6B2C] disabled:opacity-40"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="min-w-7 text-center text-sm font-bold">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => void updateQuantity(item.cartItemId, item.quantity + 1)}
                          disabled={busyItemId !== null || item.quantity >= 20}
                          aria-label={`Increase ${item.name} quantity`}
                          className="rounded-lg p-1.5 text-[#FFF8F0] hover:text-[#FF6B2C] disabled:opacity-40"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-[#E8D9C5]/55">Line subtotal</p>
                        <p className="mt-0.5 font-bold text-[#FF6B2C]">{formatINR(item.lineTotal)}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </section>

          <aside className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#26201C] p-5 space-y-4 lg:sticky lg:top-24">
            <GroupOrdering cart={cart} userId={user?.id} />
            <h2 className="text-lg font-bold text-[#FFF8F0]">Order total</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-[#E8D9C5]/75">
                <span>Subtotal</span>
                <span>{formatINR(cart.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#E8D9C5]/75">
                <span>Delivery fee</span>
                <span>{formatINR(cart.deliveryFee)}</span>
              </div>
              {cart.tax > 0 && (
                <div className="flex justify-between text-[#E8D9C5]/75">
                  <span>Tax</span>
                  <span>{formatINR(cart.tax)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-white/10 pt-3 text-base font-bold text-[#FFF8F0]">
                <span>Grand total</span>
                <span className="text-[#FF6B2C]">{formatINR(cart.total)}</span>
              </div>
            </div>
            <div className="flex gap-3 rounded-2xl border border-white/10 bg-[#26201C] p-4 text-sm">
              <MapPin className="h-5 w-5 shrink-0 text-[#FF6B2C]" />
              <div>
                <p className="font-semibold text-[#FFF8F0]">Saved delivery address</p>
                <p className="mt-1 text-[#E8D9C5]/75">{user?.defaultAddress || 'Add an address at checkout.'}</p>
                <p className="mt-1 text-xs text-[#E8D9C5]/55">Delivery availability is verified at checkout.</p>
              </div>
            </div>
            <Link
              to="/checkout"
              className="flex w-full items-center justify-center rounded-xl bg-[#FF6B2C] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-[#FF6B2C]/20 transition hover:bg-[#E55214]"
            >
              Proceed to Checkout
            </Link>
            <button
              type="button"
              disabled={loadingCart || busyItemId !== null}
              onClick={() => void handleClearCart()}
              className="w-full rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-[#E8D9C5] hover:border-rose-400/40 hover:text-rose-300 disabled:opacity-50"
            >
              Clear cart
            </button>
            <p className="text-center text-[11px] leading-relaxed text-[#E8D9C5]/50">
              Your order will be checked against the restaurant, city and account restrictions before preview.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
};

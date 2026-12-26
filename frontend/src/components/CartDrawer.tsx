import React from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR } from '../utils/currency';

export const CartDrawer: React.FC = () => {
  const {
    cart,
    isCartOpen,
    setCartOpen,
    updateCartQuantity,
    removeCartItem,
    clearCart,
    loadingCart,
  } = useApp();

  if (!isCartOpen) return null;

  const updateQuantity = (cartItemId: string, quantity: number) => {
    const confirmLargeQuantity = quantity > 10;
    if (confirmLargeQuantity && !window.confirm('This quantity is unusually large. Continue with this change?')) {
      return;
    }
    void updateCartQuantity(cartItemId, quantity, confirmLargeQuantity);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#1A1512] border-l border-white/10 h-full flex flex-col shadow-2xl">
        <div className="p-5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#FF6B2C]" />
            <h2 className="text-lg font-bold text-[#FFF8F0]">Your Cart</h2>
            {cart.itemCount > 0 && (
              <span className="px-2 py-0.5 text-xs rounded-full bg-[#FF6B2C]/20 text-[#FF6B2C] font-semibold">
                {cart.itemCount} items
              </span>
            )}
          </div>
          <button
            onClick={() => setCartOpen(false)}
            className="p-2 rounded-lg hover:bg-white/10 text-[#E8D9C5]"
            aria-label="Close cart"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {cart.items.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#26201C] flex items-center justify-center">
                <ShoppingBag className="w-7 h-7 text-[#FF6B2C]/60" />
              </div>
              <p className="text-[#FFF8F0] font-semibold">Your cart is empty</p>
              <p className="text-sm text-[#E8D9C5]/60">
                Explore restaurants or ask Twiggy Genie AI to add dishes for you.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs text-[#E8D9C5]/70 pb-2 border-b border-white/10">
                <span>
                  Ordering from <strong className="text-[#FFF8F0]">{cart.restaurantName}</strong>
                </span>
                <button
                  onClick={clearCart}
                  disabled={loadingCart}
                  className="text-rose-400 hover:text-rose-300 font-medium cursor-pointer"
                >
                  Clear All
                </button>
              </div>

              {cart.items.map((item) => (
                <div
                  key={item.cartItemId}
                  className="flex gap-3 p-3 rounded-xl bg-[#26201C] border border-white/10"
                >
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={item.name}
                      className="w-16 h-16 rounded-lg object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-lg bg-[#1A1512] border border-white/10 flex items-center justify-center shrink-0 text-xs font-mono text-[#FF6B2C]">
                      {item.itemId}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-semibold text-[#FFF8F0] truncate">
                        {item.name}
                      </h4>
                      <button
                        onClick={() => removeCartItem(item.cartItemId)}
                        className="text-[#E8D9C5]/40 hover:text-rose-400 transition cursor-pointer"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="text-xs text-[#E8D9C5]/60 mt-0.5 space-y-0.5">
                      {item.customizations.size && <div>Size: {item.customizations.size}</div>}
                      {item.customizations.spiceLevel && (
                        <div>Spice: {item.customizations.spiceLevel}</div>
                      )}
                      {item.customizations.addOns && item.customizations.addOns.length > 0 && (
                        <div>Add-ons: {item.customizations.addOns.join(', ')}</div>
                      )}
                      {item.customizations.notes && (
                        <div className="italic">&ldquo;{item.customizations.notes}&rdquo;</div>
                      )}
                    </div>

                    <div className="flex items-center justify-between mt-2.5">
                      <div className="flex items-center gap-1.5 bg-[#14110F] rounded-lg p-0.5 border border-white/10">
                        <button
                          onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                          disabled={loadingCart}
                          className="p-1 text-[#FFF8F0] hover:text-[#FF6B2C] cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-xs font-bold px-1.5">{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                          disabled={loadingCart || item.quantity >= 20}
                          className="p-1 text-[#FFF8F0] hover:text-[#FF6B2C] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-bold text-[#FF6B2C]">
                        {formatINR(item.lineTotal)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        {cart.items.length > 0 && (
          <div className="p-5 border-t border-white/10 bg-[#14110F] space-y-4">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#E8D9C5]/75">
                <span>Subtotal</span>
                <span>{formatINR(cart.subtotal)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-[#FFF8F0] pt-2 border-t border-white/10">
                <span>Total</span>
                <span className="text-[#FF6B2C]">{formatINR(cart.total)}</span>
              </div>
            </div>

            <Link
              to="/cart"
              onClick={() => setCartOpen(false)}
              className="block w-full py-3 rounded-xl bg-[#FF6B2C] hover:bg-[#E55214] text-center text-white font-semibold text-sm shadow-lg shadow-[#FF6B2C]/25 transition"
            >
              View Full Cart
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};

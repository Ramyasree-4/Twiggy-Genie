import React, { useState } from 'react';
import { Minus, Plus, Utensils, X } from 'lucide-react';
import { MenuItem } from '../types';
import { useApp } from '../context/AppContext';
import { formatINR } from '../utils/currency';

interface MenuItemModalProps {
  item: MenuItem;
  restaurantOpen: boolean;
  restaurantCity?: string;
  restaurantName?: string;
  onClose: () => void;
}

export const MenuItemModal: React.FC<MenuItemModalProps> = ({
  item,
  restaurantOpen,
  restaurantCity,
  restaurantName,
  onClose,
}) => {
  const { cart, addToCart } = useApp();
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const totalPrice = item.price * quantity;

  const handleAdd = async (replaceCart = false) => {
    setSubmitting(true);
    const ok = await addToCart({
      itemId: item.id,
      quantity,
      replaceCart,
      activeCity: restaurantCity,
      customizations: notes.trim() ? { notes: notes.trim() } : undefined,
    });
    setSubmitting(false);
    if (ok) onClose();
  };

  const differentRestaurant =
    cart.restaurantId && cart.restaurantId !== item.restaurantId;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in-up">
      <div className="w-full max-w-lg rounded-2xl bg-[#1E1916] border border-white/15 overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
        <div className="p-5 border-b border-white/10 bg-[#14110F] flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {item.image ? (
              <img
                src={item.image}
                alt={item.name}
                className="w-14 h-14 rounded-xl object-cover border border-white/10 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-[#26201C] border border-white/10 flex items-center justify-center text-[#FF6B2C]">
                <Utensils className="w-6 h-6" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[11px] font-mono text-[#E8D9C5]/60">{item.id}</span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                    item.dietary === 'veg'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : item.dietary === 'egg'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  }`}
                >
                  {item.category}
                </span>
                {item.jainFriendly && (
                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-200 border border-emerald-400/30">
                    Jain Friendly
                  </span>
                )}
              </div>
              <h3 className="text-xl font-bold text-[#FFF8F0]">{item.name}</h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full bg-[#26201C] text-white hover:bg-white/10 transition cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#E8D9C5]/75">Dataset Price</span>
            <span className="text-lg font-bold text-[#FF6B2C]">{formatINR(item.price)}</span>
          </div>

          <p className="text-sm text-[#E8D9C5]/80">{item.description}</p>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-[#26201C] border border-white/10">
              <div className="text-[#E8D9C5]/60">Prep Time</div>
              <div className="font-semibold text-[#FFF8F0] mt-0.5">{item.prepTimeMinutes} minutes</div>
            </div>
            <div className="p-3 rounded-xl bg-[#26201C] border border-white/10">
              <div className="text-[#E8D9C5]/60">Spice Level</div>
              <div className="font-semibold text-[#FFF8F0] mt-0.5">{item.spiceLevel ?? 'N/A'} / 5</div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#26201C] border border-white/10 text-xs space-y-2">
            <div>
              <div className="text-[#E8D9C5]/60">Allergens</div>
              <div className="font-semibold text-[#FFF8F0] mt-0.5">
                {!item.allergens
                  ? 'Information not available (unsafe for allergies)'
                  : item.allergens.length === 0
                    ? 'None listed in dataset'
                    : item.allergens.join(', ')}
              </div>
            </div>
            <div>
              <div className="text-[#E8D9C5]/60">Ingredients</div>
              <div className="font-semibold text-[#FFF8F0] mt-0.5">
                {item.ingredients && item.ingredients.length > 0
                  ? item.ingredients.join(', ')
                  : 'Information not available in dataset'}
              </div>
            </div>
            <div>
              <div className="text-[#E8D9C5]/60">Peanut Cross-Contamination</div>
              <div className="font-semibold text-[#FFF8F0] mt-0.5">
                {item.peanutCrossContamination || 'Information not available in dataset'}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#E8D9C5]/70 mb-2">
              Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Less oil, extra spoons..."
              className="w-full px-3 py-2 rounded-xl bg-[#26201C] border border-white/10 text-sm text-[#FFF8F0] placeholder:text-[#E8D9C5]/40 focus:outline-none focus:border-[#FF6B2C]"
            />
          </div>

          {differentRestaurant && (
            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/30 text-xs text-amber-200">
              Your cart currently has items from <strong>{cart.restaurantName}</strong>
              {cart.restaurantCity ? ` (${cart.restaurantCity})` : ''}. Adding this item from{' '}
              <strong>{restaurantName || item.restaurantId}</strong>
              {restaurantCity ? ` (${restaurantCity})` : ''} will replace your existing cart after confirmation.
            </div>
          )}
        </div>

        <div className="p-4 border-t border-white/10 bg-[#14110F] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 bg-[#26201C] rounded-xl p-1 border border-white/10">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="p-1.5 rounded-lg hover:bg-white/10 text-[#FFF8F0] cursor-pointer"
              aria-label="Decrease quantity"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-7 text-center text-sm font-bold">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(50, q + 1))}
              className="p-1.5 rounded-lg hover:bg-white/10 text-[#FFF8F0] cursor-pointer"
              aria-label="Increase quantity"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={!restaurantOpen || !item.available || submitting}
            onClick={() => handleAdd(Boolean(differentRestaurant))}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#FF6B2C] hover:bg-[#E55214] disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm transition cursor-pointer"
          >
            {!restaurantOpen
              ? 'Restaurant Closed'
              : !item.available
                ? 'Currently Unavailable'
                : differentRestaurant
                  ? `Replace & Add • ${formatINR(totalPrice)}`
                  : `Add to Cart • ${formatINR(totalPrice)}`}
          </button>
        </div>
      </div>
    </div>
  );
};

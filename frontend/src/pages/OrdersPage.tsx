import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, Package, RefreshCw, Truck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR } from '../utils/currency';

export const OrdersPage: React.FC = () => {
  const { orders, advanceOrder, cancelOrder, refreshOrders } = useApp();
  useEffect(() => {
    void refreshOrders();
    const refreshVisible = () => {
      if (document.visibilityState === 'visible') void refreshOrders();
    };
    window.addEventListener('focus', refreshVisible);
    const timer = window.setInterval(refreshVisible, 15000);
    return () => {
      window.removeEventListener('focus', refreshVisible);
      window.clearInterval(timer);
    };
  }, [refreshOrders]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#FF6B2C]">
            Order Management
          </span>
          <h1 className="text-3xl font-bold text-[#FFF8F0] mt-1">Orders & Demo Tracking</h1>
          <p className="text-sm text-[#E8D9C5]/70 mt-1">
            Review simulated order history, generated Order IDs, and simulated status progress.
          </p>
        </div>
        <button
          onClick={refreshOrders}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#26201C] border border-white/10 text-xs font-semibold text-[#FFF8F0] hover:border-[#FF6B2C]/50 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#FF6B2C]" />
          Refresh
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="text-center py-16 rounded-2xl bg-[#26201C] border border-white/10 space-y-3">
          <Package className="w-10 h-10 text-[#FF6B2C]/60 mx-auto" />
          <p className="text-lg font-semibold text-[#FFF8F0]">No orders placed yet</p>
          <Link
            to="/restaurants"
            className="inline-block px-5 py-2.5 rounded-xl bg-[#FF6B2C] text-white text-sm font-semibold"
          >
            Explore Restaurants
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {orders.map((order) => (
            <div
              key={order.orderId}
              className="rounded-2xl bg-[#26201C] border border-white/10 p-6 space-y-5 shadow-xl"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-lg font-bold text-[#FFF8F0] font-mono">
                      {order.orderId}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FF6B2C]/20 text-[#FF6B2C] border border-[#FF6B2C]/30">
                      {order.status}
                    </span>
                    {order.isDemoOrder && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-400/30">
                        Simulated Demo Order
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#E8D9C5]/60 mt-1">
                    {order.restaurantName} • Placed {new Date(order.createdAt).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-xs text-[#E8D9C5]/60">Total</div>
                    <div className="text-lg font-bold text-[#FF6B2C]">
                      {formatINR(order.total)}
                    </div>
                  </div>
                  {order.status !== 'DELIVERED' && order.status !== 'CANCELLED' && (
                    <button
                      onClick={() => advanceOrder(order.orderId)}
                      className="px-3 py-2 rounded-xl bg-[#14110F] hover:bg-[#FF6B2C] border border-white/15 text-xs font-semibold text-[#FFF8F0] transition cursor-pointer"
                      title="Simulate next delivery stage in Demo Mode"
                    >
                      Simulate Next Stage →
                    </button>
                  )}
                  {(order.status === 'PLACED' || order.status === 'ACCEPTED') && (
                    <button
                      onClick={() => cancelOrder(order.orderId)}
                      className="px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/30 border border-red-400/30 text-xs font-semibold text-red-200 transition cursor-pointer"
                    >
                      Cancel Order
                    </button>
                  )}
                </div>
              </div>

              {/* Tracking Timeline */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                {order.timeline.map((step) => (
                  <div
                    key={step.status}
                    className={`p-3 rounded-xl border ${
                      step.completed
                        ? 'bg-[#FF6B2C]/10 border-[#FF6B2C]/40'
                        : 'bg-[#14110F]/60 border-white/5 opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-[#FFF8F0]">
                      {step.completed ? (
                        <CheckCircle2 className="w-4 h-4 text-[#FF6B2C] shrink-0" />
                      ) : step.status === 'OUT_FOR_DELIVERY' ? (
                        <Truck className="w-4 h-4 text-[#E8D9C5]/50 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-[#E8D9C5]/50 shrink-0" />
                      )}
                      <span>{step.status}</span>
                    </div>
                    <p className="text-[11px] text-[#E8D9C5]/70 mt-1">{step.label}</p>
                  </div>
                ))}
              </div>

              {/* Items & Delivery Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 text-xs text-[#E8D9C5]/80">
                <div className="space-y-1">
                  <div className="font-semibold text-[#FFF8F0]">Items</div>
                  {order.items.map((item) => (
                    <div key={item.cartItemId} className="flex justify-between">
                      <span>{item.quantity}× {item.name}</span>
                      <span>{formatINR(item.lineTotal)}</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-1 md:text-right">
                  <div className="font-semibold text-[#FFF8F0]">Delivery Details</div>
                  <div>{order.deliveryAddress}</div>
                  <div className="text-[#E8D9C5]/60">{order.paymentMethod}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

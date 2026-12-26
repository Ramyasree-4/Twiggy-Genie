import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { CartCustomization, CartSummary, Order, UserProfile } from '../types';
import { useToast } from './ToastContext';
import { resolveSharedCity } from './citySelection';

interface AppContextValue {
  cart: CartSummary;
  user: UserProfile | null;
  orders: Order[];
  availableCities: string[];
  selectedCity: string;
  setSelectedCity: (city: string) => void;
  demoMode: boolean;
  isCartOpen: boolean;
  isReviewOpen: boolean;
  loadingCart: boolean;
  setCartOpen: (open: boolean) => void;
  setReviewOpen: (open: boolean) => void;
  refreshCart: () => Promise<void>;
  refreshOrders: () => Promise<void>;
  refreshUser: () => Promise<void>;
  addToCart: (payload: {
    itemId: string;
    quantity?: number;
    replaceCart?: boolean;
    activeCity?: string;
    customizations?: CartCustomization;
  }) => Promise<boolean>;
  updateCartQuantity: (cartItemId: string, quantity: number, confirmLargeQuantity?: boolean) => Promise<void>;
  removeCartItem: (cartItemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  toggleFavorite: (restaurantId: string) => Promise<void>;
  updateProfile: (payload: Partial<UserProfile>) => Promise<void>;
  placeConfirmedOrder: (payload: {
    confirmationId: string;
    deliveryAddress: string;
    paymentMethod: string;
    acknowledgeLargeOrder?: boolean;
    notes?: string;
  }) => Promise<Order | null>;
  advanceOrder: (orderId: string) => Promise<void>;
  cancelOrder: (orderId: string) => Promise<void>;
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    city: string;
    defaultAddress: string;
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    budget: number;
  }) => Promise<boolean>;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  isAuthenticated: boolean;
  authLoading: boolean;
  setCartState: (cart: CartSummary) => void;
}

const EMPTY_CART: CartSummary = {
  items: [],
  restaurantId: null,
  restaurantName: null,
  itemCount: 0,
  subtotal: 0,
  tax: 0,
  deliveryFee: 0,
  total: 0,
};

const AppContext = createContext<AppContextValue | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [cart, setCart] = useState<CartSummary>(EMPTY_CART);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [availableCities, setAvailableCities] = useState<string[]>([]);
  const [allCitiesSelected, setAllCitiesSelected] = useState(false);
  const [guestCity, setGuestCity] = useState('All');
  const selectedCity = resolveSharedCity(user?.city, allCitiesSelected, guestCity);
  const cityUpdates = useRef<Promise<void>>(Promise.resolve());
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [demoMode, setDemoMode] = useState<boolean>(true);
  const [isCartOpen, setCartOpen] = useState(false);
  const [isReviewOpen, setReviewOpen] = useState(false);
  const [loadingCart, setLoadingCart] = useState(false);
  const cartRevision = useRef(0);
  const cartMutations = useRef(0);
  const setCartState = useCallback((next: CartSummary) => {
    cartRevision.current++;
    setCart(next);
  }, []);
  const beginCartMutation = () => {
    cartRevision.current++;
    cartMutations.current++;
    setLoadingCart(true);
  };
  const endCartMutation = () => {
    cartRevision.current++;
    cartMutations.current--;
    setLoadingCart(cartMutations.current > 0);
  };

  const setSelectedCity = useCallback((city: string) => {
    if (city !== 'All' && !availableCities.includes(city)) {
      showToast(`Unsupported city "${city}". Select a city from the dataset.`, 'error');
      return;
    }
    if (city === 'All') {
      setAllCitiesSelected(true);
      return;
    }
    setAllCitiesSelected(false);
    if (!user) {
      setGuestCity(city);
      return;
    }
    const token = localStorage.getItem('tg_token');
    // Serialize rapid selections so the last selection is also the saved one.
    cityUpdates.current = cityUpdates.current.then(async () => {
      if (!token || localStorage.getItem('tg_token') !== token) return;
      try {
        const result = await api.updateUser({ city });
        if (localStorage.getItem('tg_token') === token) {
          setUser(prev => prev?.id === result.user.id ? { ...prev, city: result.user.city } : prev);
        }
      } catch (err) {
        if (localStorage.getItem('tg_token') === token) showToast(err instanceof Error ? err.message : 'Could not save city.', 'error');
      }
    });
  }, [availableCities, showToast, user]);

  const clearLocalSession = useCallback(() => {
    cartRevision.current++;
    localStorage.removeItem('tg_token');
    setIsAuthenticated(false);
    setUser(null);
    setAllCitiesSelected(false);
    setGuestCity('All');
    setCart(EMPTY_CART);
    setOrders([]);
    setCartOpen(false);
    setReviewOpen(false);
  }, []);

  const promptLogin = useCallback(() => {
    showToast('Please sign in to access your account.', 'info');
    navigate('/login', {
      state: { from: { pathname: location.pathname, search: location.search } },
    });
  }, [location.pathname, location.search, navigate, showToast]);

  const refreshCart = useCallback(async () => {
    if (!isAuthenticated) {
      setCart(EMPTY_CART);
      return;
    }
    if (cartMutations.current > 0) return;
    const revision = cartRevision.current;
    try {
      const data = await api.getCart();
      if (revision === cartRevision.current && cartMutations.current === 0) setCart(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load your cart.', 'error');
    }
  }, [isAuthenticated, showToast]);

  // Pick up changes made by the assistant, MCP clients or another browser tab.
  useEffect(() => {
    if (!isAuthenticated) return;
    void refreshCart();
    const refreshVisible = () => {
      if (document.visibilityState === 'visible') void refreshCart();
    };
    const timer = window.setInterval(refreshVisible, 8000);
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [isAuthenticated, refreshCart]);

  const refreshOrders = useCallback(async () => {
    if (!isAuthenticated) {
      setOrders([]);
      return;
    }
    try {
      const data = await api.getOrders();
      setOrders(data.orders);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load your orders.', 'error');
    }
  }, [isAuthenticated, showToast]);

  const refreshUser = useCallback(async () => {
    if (!isAuthenticated) {
      setUser(null);
      return;
    }
    const token = localStorage.getItem('tg_token');
    try {
      const data = await api.getUser();
      if (localStorage.getItem('tg_token') === token) setUser(data.user);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load your profile.', 'error');
    }
  }, [isAuthenticated, showToast]);

  useEffect(() => {
    let active = true;
    api.getRestaurants()
      .then((result) => {
        if (!active) return;
        setAvailableCities(result.cities);
        localStorage.removeItem('tg_city');
      })
      .catch((err) => {
        if (active) showToast(err instanceof Error ? err.message : 'Could not load supported cities.', 'error');
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  useEffect(() => {
    api
      .getHealth()
      .then((h) => setDemoMode(h.demoMode))
      .catch(() => setDemoMode(true));
    let active = true;
    const token = localStorage.getItem('tg_token');
    if (!token) {
      setAuthLoading(false);
      return () => {
        active = false;
      };
    }
    Promise.all([api.getUser(), api.getCart(), api.getOrders()])
      .then(([userData, cartData, orderData]) => {
        if (!active || localStorage.getItem('tg_token') !== token) return;
        setUser(userData.user);
        setCart(cartData);
        setOrders(orderData.orders);
        setIsAuthenticated(true);
      })
      .catch((err) => {
        if (!active) return;
        if ((err as Error & { status?: number }).status === 401) {
          clearLocalSession();
        } else {
          showToast(err instanceof Error ? err.message : 'Could not restore your session.', 'error');
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clearLocalSession, showToast]);

  useEffect(() => {
    const handleUnauthorized = () => {
      if (!localStorage.getItem('tg_token')) return;
      clearLocalSession();
      showToast('Your session expired. Please sign in again.', 'error');
      navigate('/login', {
        replace: true,
        state: { from: { pathname: location.pathname, search: location.search } },
      });
    };
    window.addEventListener('tg:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('tg:unauthorized', handleUnauthorized);
  }, [clearLocalSession, location.pathname, location.search, navigate, showToast]);

  const handleSetCartOpen = useCallback((open: boolean) => {
    if (open && !isAuthenticated) {
      promptLogin();
      return;
    }
    setCartOpen(open);
  }, [isAuthenticated, promptLogin]);

  const addToCart = async (payload: {
    itemId: string;
    quantity?: number;
    replaceCart?: boolean;
    activeCity?: string;
    customizations?: CartCustomization;
  }): Promise<boolean> => {
    if (!isAuthenticated) {
      promptLogin();
      return false;
    }
    beginCartMutation();
    try {
      const updated = await api.addToCart(payload);
      setCart(updated);
      showToast('Added item to your cart', 'success');
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not add item';
      showToast(message, 'error');
      return false;
    } finally {
      endCartMutation();
    }
  };

  const updateCartQuantity = async (
    cartItemId: string,
    quantity: number,
    confirmLargeQuantity = false
  ) => {
    beginCartMutation();
    try {
      const updated = await api.updateCartItem(cartItemId, quantity, confirmLargeQuantity);
      setCart(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      endCartMutation();
    }
  };

  const removeCartItem = async (cartItemId: string) => {
    beginCartMutation();
    try {
      const updated = await api.removeCartItem(cartItemId);
      setCart(updated);
      showToast('Removed item from cart', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Remove failed', 'error');
    } finally {
      endCartMutation();
    }
  };

  const clearCart = async () => {
    beginCartMutation();
    try {
      const updated = await api.clearCart();
      setCart(updated);
      showToast('Cart cleared', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Clear failed', 'error');
    } finally {
      endCartMutation();
    }
  };

  const toggleFavorite = async (restaurantId: string) => {
    if (!isAuthenticated) {
      promptLogin();
      return;
    }
    try {
      const res = await api.toggleFavorite(restaurantId);
      setUser((prev) =>
        prev ? { ...prev, favoriteRestaurantIds: res.favoriteRestaurantIds } : prev
      );
      const isFav = res.favoriteRestaurantIds.includes(restaurantId);
      showToast(isFav ? 'Saved to favorites' : 'Removed from favorites', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update favorites', 'error');
    }
  };

  const updateProfile = async (payload: Partial<UserProfile>) => {
    if (!isAuthenticated) {
      promptLogin();
      return;
    }
    try {
      const token = localStorage.getItem('tg_token');
      await cityUpdates.current;
      if (localStorage.getItem('tg_token') !== token) return;
      const res = await api.updateUser(payload);
      if (localStorage.getItem('tg_token') !== token) return;
      setUser(res.user);
      if (payload.city) setAllCitiesSelected(false);
      showToast('Profile updated', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Profile update failed', 'error');
    }
  };

  const placeConfirmedOrder = async (payload: {
    confirmationId: string;
    deliveryAddress: string;
    paymentMethod: string;
    acknowledgeLargeOrder?: boolean;
    notes?: string;
  }): Promise<Order | null> => {
    if (!isAuthenticated) {
      promptLogin();
      return null;
    }
    if (!payload.confirmationId.trim()) {
      showToast('Preview the order before placing it.', 'error');
      return null;
    }
    beginCartMutation();
    try {
      const res = await api.placeOrder({
        confirmed: true,
        confirmationId: payload.confirmationId,
        acknowledgeLargeOrder: payload.acknowledgeLargeOrder,
        deliveryAddress: payload.deliveryAddress,
        paymentMethod: payload.paymentMethod,
        notes: payload.notes,
      });
      setOrders((prev) => [res.order, ...prev]);
      setCartState(EMPTY_CART);
      setReviewOpen(false);
      setCartOpen(false);
      showToast(`${res.order.isDemoOrder ? 'Demo order' : 'Order'} ${res.order.orderId} confirmed!`, 'success');
      return res.order;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to place order', 'error');
      throw err instanceof Error ? err : new Error('Failed to place order');
    } finally {
      endCartMutation();
    }
  };

  const advanceOrder = async (orderId: string) => {
    if (!isAuthenticated) {
      promptLogin();
      return;
    }
    try {
      const res = await api.advanceOrderStatus(orderId);
      setOrders((prev) => prev.map((o) => (o.orderId === orderId ? res.order : o)));
      showToast(`Order ${orderId} updated to ${res.order.status}`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not advance order', 'error');
    }
  };

  const cancelOrder = async (orderId: string) => {
    if (!isAuthenticated) {
      promptLogin();
      return;
    }
    try {
      const res = await api.cancelOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.orderId === orderId ? res.order : o)));
      showToast(`Order ${orderId} cancelled`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel order', 'error');
    }
  };

  const signup = async (payload: {
    name: string;
    email: string;
    password: string;
    city: string;
    defaultAddress: string;
    diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
    allergens: string[];
    budget: number;
  }): Promise<boolean> => {
    try {
      await api.signup(payload);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Signup failed', 'error');
      return false;
    }
    showToast('Account created. Please sign in.', 'success');
    return true;
  };

  const login = async (email: string, password: string): Promise<boolean> => {
    let res: Awaited<ReturnType<typeof api.login>>;
    try {
      res = await api.login({ email, password });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Login failed', 'error');
      return false;
    }
    localStorage.setItem('tg_token', res.token);
    setAllCitiesSelected(false);
    setGuestCity('All');
    setUser(res.user);
    setIsAuthenticated(true);
    setAuthLoading(false);
    try {
      const [cartData, orderData] = await Promise.all([api.getCart(), api.getOrders()]);
      setCart(cartData);
      setOrders(orderData.orders);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load your account data.', 'error');
    }
    showToast('Signed in successfully!', 'success');
    return true;
  };

  const logout = async () => {
    if (!localStorage.getItem('tg_token')) {
      clearLocalSession();
      navigate('/', { replace: true });
      return;
    }
    try {
      await api.logout();
      clearLocalSession();
      navigate('/', { replace: true });
      showToast('Signed out securely.', 'info');
    } catch (err) {
      if ((err as Error & { status?: number }).status === 401) {
        clearLocalSession();
        navigate('/', { replace: true });
        showToast('Your session was already expired.', 'info');
        return;
      }
      showToast(err instanceof Error ? err.message : 'Could not sign out. Please try again.', 'error');
    }
  };

  return (
    <AppContext.Provider
      value={{
        cart,
        user,
        orders,
        availableCities,
        selectedCity,
        setSelectedCity,
        demoMode,
        isCartOpen,
        isReviewOpen,
        loadingCart,
        setCartOpen: handleSetCartOpen,
        setReviewOpen,
        refreshCart,
        refreshOrders,
        refreshUser,
        addToCart,
        updateCartQuantity,
        removeCartItem,
        clearCart,
        toggleFavorite,
        updateProfile,
        placeConfirmedOrder,
        advanceOrder,
        cancelOrder,
        signup,
        login,
        logout,
        isAuthenticated,
        authLoading,
        setCartState,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

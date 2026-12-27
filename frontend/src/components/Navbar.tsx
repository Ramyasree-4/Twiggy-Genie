import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bot,
  Menu,
  Search,
  ShoppingBag,
  Sparkles,
  LogIn,
  LogOut,
  MapPin,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const Navbar: React.FC = () => {
  const {
    cart,
    demoMode,
    isAuthenticated,
    logout,
    availableCities,
    selectedCity,
    setSelectedCity,
  } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const navigate = useNavigate();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchText.trim();
    navigate(q ? `/restaurants?q=${encodeURIComponent(q)}` : '/restaurants');
    setMobileOpen(false);
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center shrink-0 whitespace-nowrap text-[13px] font-medium transition-colors px-2 py-1.5 rounded-lg ${
      isActive
        ? 'text-[#FF6B2C] bg-[#FF6B2C]/10'
        : 'text-[#FFF8F0]/80 hover:text-[#FFF8F0] hover:bg-white/5'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#14110F]/90 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-2 xl:gap-3">
          {/* Brand */}
          <Link to="/" className="flex items-center gap-2.5 shrink-0 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#FF6B2C] to-[#E55214] flex items-center justify-center shadow-lg shadow-[#FF6B2C]/25 group-hover:scale-105 transition">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="flex flex-col">
              <span className="font-bold text-lg tracking-tight text-[#FFF8F0] leading-none">
                Twiggy <span className="text-[#FF6B2C]">Genie</span>
              </span>
              {demoMode && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90 mt-0.5">
                  Sample / Demo Mode
                </span>
              )}
            </div>
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden xl:flex items-center gap-0.5 min-w-0">
            <NavLink to="/" className={navLinkClass} end>
              Home
            </NavLink>
            <NavLink to="/restaurants" className={navLinkClass}>
              Restaurants
            </NavLink>
            <label className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#1A1512] px-2 py-1.5 text-xs text-[#E8D9C5]/70">
              <MapPin className="h-3.5 w-3.5 text-[#FF6B2C]" />
              <span className="sr-only">Select city</span>
              <select
                value={selectedCity}
                onChange={(event) => setSelectedCity(event.target.value)}
                aria-label="Select city"
                className="max-w-24 bg-transparent text-[#FFF8F0] outline-none"
              >
                <option value="All">All Cities</option>
                {availableCities.map((city) => <option key={city} value={city}>{city}</option>)}
              </select>
            </label>
            <NavLink to="/assistant" className={navLinkClass}>
              <span className="inline-flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-[#FF6B2C]" />
                AI Assistant
              </span>
            </NavLink>
            <NavLink to="/cart" className={navLinkClass}>
              Preview Cart
            </NavLink>
            {isAuthenticated && (
              <NavLink to="/orders" className={navLinkClass}>
                Orders
              </NavLink>
            )}
            <NavLink to="/about" className={navLinkClass}>
              About & Contact
            </NavLink>
          </nav>

          {/* Search & Actions */}
          <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
            <form onSubmit={handleSearch} className="hidden xl:flex items-center relative">
              <Search className="w-4 h-4 text-[#E8D9C5]/50 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search cuisines or dishes..."
                className="w-32 2xl:w-48 pl-9 pr-2 py-1.5 text-sm rounded-xl bg-[#26201C] border border-white/10 text-[#FFF8F0] placeholder:text-[#E8D9C5]/40 focus:outline-none focus:border-[#FF6B2C]/60 transition"
              />
            </form>

            {isAuthenticated ? (
              <>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#26201C] px-2.5 py-2 text-sm font-medium text-[#FFF8F0]/80 transition hover:border-[#FF6B2C]/40 hover:text-[#FF6B2C]"
                  aria-label="Profile"
                >
                  <User className="h-4 w-4" />
                  <span className="hidden md:inline">Profile</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void logout();
                  }}
                  className="hidden items-center gap-1.5 rounded-xl border border-white/10 px-2.5 py-2 text-sm font-medium text-[#E8D9C5]/75 transition hover:border-rose-400/40 hover:text-rose-300 sm:inline-flex"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden items-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold text-[#E8D9C5]/80 transition hover:text-[#FFF8F0] sm:inline-flex"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Log In</span>
                </Link>
                <Link
                  to="/signup"
                  className="hidden items-center gap-1.5 rounded-xl bg-[#FF6B2C] px-3 py-2 text-sm font-semibold text-white shadow-lg shadow-[#FF6B2C]/15 transition hover:bg-[#E55214] sm:inline-flex"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Sign Up</span>
                </Link>
              </>
            )}

            <Link
              to="/cart"
              className="relative flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FF6B2C] hover:bg-[#E55214] text-white font-semibold text-sm shadow-lg shadow-[#FF6B2C]/20 transition cursor-pointer"
              aria-label="View cart"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden sm:inline">Cart</span>
              {cart.itemCount > 0 && (
                <span className="px-1.5 py-0.5 text-xs rounded-full bg-[#14110F] text-[#FFF8F0] font-bold">
                  {cart.itemCount}
                </span>
              )}
            </Link>

            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="xl:hidden p-2 rounded-xl bg-[#26201C] border border-white/10 text-[#FFF8F0]"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Nav */}
      {mobileOpen && (
        <div id="mobile-navigation" className="xl:hidden max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-white/10 bg-[#1A1512] px-4 py-4 space-y-3">
          <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#26201C] px-3 py-2 text-sm text-[#E8D9C5]/70">
            <MapPin className="h-4 w-4 text-[#FF6B2C]" />
            <span>City</span>
            <select
              value={selectedCity}
              onChange={(event) => setSelectedCity(event.target.value)}
              aria-label="Select city"
              className="ml-auto bg-[#14110F] text-[#FFF8F0] rounded-lg px-2 py-1 border border-white/10"
            >
              <option value="All">All Cities</option>
              {availableCities.map((city) => <option key={city} value={city}>{city}</option>)}
            </select>
          </label>
          <form onSubmit={handleSearch} className="relative">
            <Search className="w-4 h-4 text-[#E8D9C5]/50 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search restaurants or cuisines..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-[#26201C] border border-white/10 text-[#FFF8F0]"
            />
          </form>
          <div className="flex flex-col gap-1">
            {[
              { to: '/', label: 'Home' },
              { to: '/restaurants', label: 'Explore Restaurants' },
              { to: '/assistant', label: 'AI Assistant' },
              { to: '/cart', label: 'Preview Cart' },
              ...(isAuthenticated
                ? [
                    { to: '/orders', label: 'Orders & Tracking' },
                    { to: '/profile', label: 'Profile & Favorites' },
                  ]
                : []),
              { to: '/about', label: 'About & Contact' },
              ...(!isAuthenticated
                ? [
                    { to: '/login', label: 'Log In' },
                    { to: '/signup', label: 'Sign Up' },
                  ]
                : []),
            ].map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={navLinkClass}
                end={item.to === '/'}
              >
                {item.label}
              </NavLink>
            ))}
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void logout();
                }}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-300 transition hover:bg-rose-400/10"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

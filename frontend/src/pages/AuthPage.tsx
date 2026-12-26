import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, LockKeyhole, Mail, MapPin, Sparkles, UserRound } from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';

interface AuthPageProps {
  mode: 'login' | 'signup';
}

interface ReturnLocation {
  from?: {
    pathname?: string;
    search?: string;
    hash?: string;
  };
  accountCreated?: boolean;
  createdEmail?: string;
}

const fieldClassName =
  'w-full rounded-xl border border-white/10 bg-[#1A1512] py-3 pl-10 pr-3 text-sm text-[#FFF8F0] placeholder:text-[#E8D9C5]/40 outline-none transition focus:border-[#FF6B2C]/70 focus:ring-2 focus:ring-[#FF6B2C]/10';

export const AuthPage: React.FC<AuthPageProps> = ({ mode }) => {
  const isSignup = mode === 'signup';
  const { signup, login, isAuthenticated, authLoading } = useApp();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const authLocationState = location.state as ReturnLocation | null;
  const [name, setName] = useState('');
  const [email, setEmail] = useState(authLocationState?.createdEmail || '');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('');
  const [cities, setCities] = useState<string[]>([]);
  const [citiesError, setCitiesError] = useState('');
  const [address, setAddress] = useState('');
  const [loadingCities, setLoadingCities] = useState(isSignup);
  const [submitting, setSubmitting] = useState(false);

  const returnLocation = authLocationState?.from;
  const returnTo = returnLocation?.pathname?.startsWith('/') && !returnLocation.pathname.startsWith('//')
    ? `${returnLocation.pathname}${returnLocation.search || ''}${returnLocation.hash || ''}`
    : '/profile';

  useEffect(() => {
    if (!isSignup) return;
    api.getRestaurants()
      .then((result) => {
        setCities(result.cities);
        setCity((current) => current || result.cities[0] || '');
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Could not load available cities.';
        setCitiesError(message);
        showToast(message, 'error');
      })
      .finally(() => setLoadingCities(false));
  }, [isSignup, showToast]);

  if (!authLoading && isAuthenticated) {
    return <Navigate to={returnTo} replace />;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    const success = isSignup
      ? await signup({
          name,
          email,
          password,
          city,
          defaultAddress: address,
          diet: 'nonveg',
          allergens: [],
          budget: 2000,
        })
      : await login(email, password);
    setSubmitting(false);
    if (!success) return;
    if (isSignup) {
      setPassword('');
      navigate('/login', {
        replace: true,
        state: { ...authLocationState, accountCreated: true, createdEmail: email },
      });
      return;
    }
    navigate(returnTo, { replace: true });
  };

  return (
    <section className="relative flex min-h-[calc(100vh-9rem)] items-center justify-center overflow-hidden px-4 py-12 sm:px-6">
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-[34rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#FF6B2C]/[0.06] blur-3xl" />
      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-3xl border border-white/10 bg-[#1E1916] shadow-2xl shadow-black/30 lg:grid-cols-[0.9fr_1.1fr]">
        <aside className="relative hidden min-h-[38rem] flex-col justify-between overflow-hidden bg-gradient-to-br from-[#322017] via-[#211712] to-[#17120F] p-10 lg:flex">
          <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full border border-[#FF6B2C]/15" />
          <div className="absolute -right-8 -top-8 h-48 w-48 rounded-full border border-[#FF6B2C]/20" />
          <div className="relative">
            <Link to="/" className="inline-flex items-center gap-2 text-sm text-[#E8D9C5]/70 hover:text-[#FFF8F0]">
              <ArrowLeft className="h-4 w-4" />
              Back to Twiggy Genie
            </Link>
          </div>
          <div className="relative">
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF6B2C] to-[#E55214] shadow-lg shadow-[#FF6B2C]/20">
              <Sparkles className="h-7 w-7 text-white" />
            </div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.24em] text-[#FF8A58]">
              Your table is waiting
            </p>
            <h1 className="font-display text-4xl font-bold leading-tight text-[#FFF8F0]">
              Good food,
              <br />
              made personal.
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-6 text-[#E8D9C5]/65">
              Keep your favorites, profile preferences, cart and order history together in your own account.
            </p>
          </div>
          <p className="relative text-xs text-[#E8D9C5]/40">
            Thoughtful choices. Safer ordering. A little Twiggy magic.
          </p>
        </aside>

        <div className="flex items-center px-6 py-10 sm:px-10 lg:px-14">
          <div className="mx-auto w-full max-w-md">
            <Link to="/" className="mb-8 inline-flex items-center gap-2 text-xs text-[#E8D9C5]/60 hover:text-[#FFF8F0] lg:hidden">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to home
            </Link>
            <div className="mb-8">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#FF6B2C]/20 bg-[#FF6B2C]/[0.08] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#FF8A58]">
                <Sparkles className="h-3.5 w-3.5" />
                Twiggy Genie Account
              </div>
              <h2 className="text-3xl font-bold tracking-tight text-[#FFF8F0]">
                {isSignup ? 'Create your account' : 'Welcome back'}
              </h2>
              <p className="mt-2 text-sm text-[#E8D9C5]/65">
                {isSignup
                  ? 'Sign up to save your profile and keep your orders in one place.'
                  : 'Sign in to pick up where your next great meal begins.'}
              </p>
              {!isSignup && authLocationState?.accountCreated && (
                <p role="status" className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.08] px-4 py-3 text-sm text-emerald-200">
                  Account created successfully. Sign in with your new email and password.
                </p>
              )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {isSignup && (
                <>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-[#E8D9C5]/80">Full name</span>
                    <span className="relative block">
                      <UserRound className="absolute left-3.5 top-3.5 h-4 w-4 text-[#E8D9C5]/40" />
                      <input
                        autoComplete="name"
                        required
                        minLength={2}
                        maxLength={100}
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="Your name"
                        className={fieldClassName}
                      />
                    </span>
                    {citiesError && <span className="mt-1 block text-[11px] text-rose-300">{citiesError}</span>}
                  </label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-[#E8D9C5]/80">City</span>
                      <select
                        required
                        disabled={loadingCities || cities.length === 0}
                        value={city}
                        onChange={(event) => setCity(event.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-[#1A1512] px-3 py-3 text-sm text-[#FFF8F0] outline-none focus:border-[#FF6B2C]/70"
                      >
                        <option value="" disabled>{loadingCities ? 'Loading cities…' : 'Choose a city'}</option>
                        {cities.map((cityName) => <option key={cityName} value={cityName}>{cityName}</option>)}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-semibold text-[#E8D9C5]/80">Delivery address</span>
                      <span className="relative block">
                        <MapPin className="absolute left-3.5 top-3.5 h-4 w-4 text-[#E8D9C5]/40" />
                        <input
                          autoComplete="street-address"
                          required
                          minLength={3}
                          maxLength={250}
                          value={address}
                          onChange={(event) => setAddress(event.target.value)}
                          placeholder="Street or neighborhood"
                          className={fieldClassName}
                        />
                      </span>
                    </label>
                  </div>
                </>
              )}

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#E8D9C5]/80">Email address</span>
                <span className="relative block">
                  <Mail className="absolute left-3.5 top-3.5 h-4 w-4 text-[#E8D9C5]/40" />
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                    className={fieldClassName}
                  />
                </span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#E8D9C5]/80">Password</span>
                <span className="relative block">
                  <LockKeyhole className="absolute left-3.5 top-3.5 h-4 w-4 text-[#E8D9C5]/40" />
                  <input
                    type="password"
                    autoComplete={isSignup ? 'new-password' : 'current-password'}
                    required
                    minLength={isSignup ? 8 : 1}
                    maxLength={100}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={isSignup ? 'At least 8 characters' : 'Your password'}
                    className={fieldClassName}
                  />
                </span>
                {isSignup && <span className="mt-1.5 block text-[11px] text-[#E8D9C5]/45">Use at least 8 characters.</span>}
              </label>

              <button
                type="submit"
                disabled={submitting || (isSignup && (loadingCities || cities.length === 0))}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF6B2C] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-[#FF6B2C]/15 transition hover:bg-[#E55214] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-[#E8D9C5]/60">
              {isSignup ? 'Already have an account?' : 'New to Twiggy Genie?'}{' '}
              <Link
                to={isSignup ? '/login' : '/signup'}
                state={location.state}
                className="font-semibold text-[#FF8A58] hover:text-[#FF6B2C]"
              >
                {isSignup ? 'Sign in' : 'Create an account'}
              </Link>
            </p>
            <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-[#E8D9C5]/35">
              <LockKeyhole className="h-3 w-3" />
              Your password is protected and never shown on your profile.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};

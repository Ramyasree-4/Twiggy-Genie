import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { DEFAULT_DEMO_USER_ID, store } from '../store/state.js';
import { persistState } from '../store/state.js';
import { DietProfile, StoredUser, UserProfile } from '../types/index.js';
import { DELIVERY_LOCALITIES } from '../data/deliveryLocalities.js';

export interface JwtPayload {
  sub: string;
  exp?: number;
  jti?: string;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash?: string): boolean {
  if (!storedHash) return false;
  if (storedHash.includes(':')) {
    const [salt, keyHex] = storedHash.split(':');
    if (!salt || !keyHex) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  }
  // Legacy unsalted SHA-256 fallback for any pre-existing records
  const legacy = crypto.createHash('sha256').update(password).digest('hex');
  return storedHash === legacy;
}

export function authenticatedSessionKey(userId: string, authHeader: string | undefined): string {
  if (!authHeader) throw new Error('Missing Authorization header');
  return `${userId}:${hashToken(authHeader)}`;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function signUserToken(userId: string): string {
  return jwt.sign({ sub: userId, jti: crypto.randomUUID() }, env.jwtSecret, { expiresIn: '24h' });
}

export function verifyBearerToken(authHeader?: string): string {
  const match = authHeader && /^Bearer\s+(\S+)$/i.exec(authHeader);
  if (!match) {
    if (!authHeader) throw new Error('Missing Authorization header');
    throw new Error('Invalid Bearer token');
  }
  const token = match[1];
  let decoded: JwtPayload;
  try {
    decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
  } catch {
    throw new Error('Invalid Bearer token');
  }
  if (!decoded.sub || !store.users.has(decoded.sub)) {
    throw new Error('Unknown user token');
  }
  const tokenHash = hashToken(token);
  const revokedUntil = store.revokedTokens.get(tokenHash);
  if (revokedUntil && revokedUntil > Math.floor(Date.now() / 1000)) {
    throw new Error('Invalid Bearer token');
  }
  if (revokedUntil) {
    store.revokedTokens.delete(tokenHash);
    persistState();
  }
  return decoded.sub;
}

export function revokeBearerToken(authHeader?: string): void {
  const match = authHeader && /^Bearer\s+(\S+)$/i.exec(authHeader);
  if (!match) {
    if (!authHeader) throw new Error('Missing Authorization header');
    throw new Error('Invalid Bearer token');
  }
  let decoded: JwtPayload;
  try {
    decoded = jwt.verify(match[1], env.jwtSecret) as JwtPayload;
  } catch {
    throw new Error('Invalid Bearer token');
  }
  if (!decoded.sub || !decoded.exp || !store.users.has(decoded.sub)) {
    throw new Error('Unknown user token');
  }
  const now = Math.floor(Date.now() / 1000);
  for (const [hash, expiresAt] of store.revokedTokens) {
    if (expiresAt <= now) store.revokedTokens.delete(hash);
  }
  store.revokedTokens.set(hashToken(match[1]), decoded.exp);
  persistState();
}

export function resolveOptionalUserId(authHeader?: string): string {
  if (!authHeader) return DEFAULT_DEMO_USER_ID;
  return verifyBearerToken(authHeader);
}

export function createEvalUser(params: {
  diet: DietProfile;
  allergens: string[];
  city: string;
  budget: number;
}): { user: UserProfile; token: string } {
  const id = `eval-${crypto.randomUUID().slice(0, 12)}`;
  const user: StoredUser = {
    id,
    name: `Eval User (${params.city})`,
    email: `${id}@eval.twiggygenie.local`,
    phone: '+91 90000 00000',
    defaultAddress: DELIVERY_LOCALITIES[params.city]?.[0]
      ? `${DELIVERY_LOCALITIES[params.city][0]}, ${params.city}`
      : '',
    city: params.city,
    diet: params.diet,
    allergens: params.allergens,
    budget: params.budget,
    dietaryPreference:
      params.diet === 'veg' || params.diet === 'jain'
        ? 'veg'
        : params.diet === 'eggetarian'
          ? 'egg'
          : 'all',
    favoriteRestaurantIds: [],
  };
  store.users.set(id, user);
  const token = signUserToken(id);
  persistState();
  return { user: sanitizeUser(user), token };
}

export function signupUser(params: {
  name: string;
  email: string;
  password: string;
  city: string;
  defaultAddress: string;
  diet: DietProfile;
  allergens: string[];
  budget: number;
}): { user: UserProfile } {
  if (params.password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
  const emailLower = params.email.trim().toLowerCase();
  for (const existing of store.users.values()) {
    if (existing.email.toLowerCase() === emailLower) {
      throw new Error('An account with this email already exists.');
    }
  }
  const id = `user-${crypto.randomUUID().slice(0, 10)}`;
  const user: StoredUser = {
    id,
    name: params.name.trim(),
    email: emailLower,
    phone: '',
    defaultAddress: params.defaultAddress.trim(),
    city: params.city.trim(),
    diet: params.diet,
    allergens: params.allergens,
    budget: params.budget,
    dietaryPreference:
      params.diet === 'veg' || params.diet === 'jain'
        ? 'veg'
        : params.diet === 'eggetarian'
          ? 'egg'
          : 'all',
    favoriteRestaurantIds: [],
    passwordHash: hashPassword(params.password),
  };
  store.users.set(id, user);
  persistState();
  return { user: sanitizeUser(user) };
}

export function loginUser(email: string, password: string): { user: UserProfile; token: string } {
  const emailLower = email.trim().toLowerCase();
  for (const existing of store.users.values()) {
    if (existing.email.toLowerCase() === emailLower && verifyPassword(password, existing.passwordHash)) {
      return { user: sanitizeUser(existing), token: signUserToken(existing.id) };
    }
  }
  throw new Error('Invalid email or password.');
}

export function sanitizeUser(u: StoredUser): UserProfile {
  const { passwordHash: _pw, ...rest } = u;
  return rest;
}

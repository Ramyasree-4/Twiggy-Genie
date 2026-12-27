import { Router } from 'express';
import { z } from 'zod';
import { createEvalUser, loginUser, revokeBearerToken, signupUser } from '../services/authService.js';
import { evalTokenRateLimit } from '../services/evalTokenRateLimit.js';

const router = Router();

const evalTokenSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']),
  allergens: z.array(z.string()).default([]),
  city: z.string().min(1),
  budget: z.number().positive(),
});

const signupSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(100),
  city: z.string().min(1),
  defaultAddress: z.string().min(3).max(250),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).default('nonveg'),
  allergens: z.array(z.string()).default([]),
  budget: z.number().positive().default(2000),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

// Required contract: POST /api/eval/token
router.post('/eval/token', evalTokenRateLimit, (req, res) => {
  const parsed = evalTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid eval token profile', details: parsed.error.flatten() });
    return;
  }
  const { token } = createEvalUser(parsed.data);
  res.json({ token });
});

router.post('/auth/signup', (req, res, next) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid signup payload', details: parsed.error.flatten() });
    return;
  }
  try {
    const result = signupUser(parsed.data);
    res.status(201).json(result);
  } catch (err) {
    if (err instanceof Error && err.message === 'An account with this email already exists.') {
      res.status(409).json({ error: err.message });
      return;
    }
    next(err);
  }
});

router.post('/auth/login', (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login payload' });
    return;
  }
  try {
    const result = loginUser(parsed.data.email, parsed.data.password);
    res.json(result);
  } catch (err) {
    if (err instanceof Error && err.message === 'Invalid email or password.') {
      res.status(401).json({ error: err.message });
      return;
    }
    next(err);
  }
});

router.post('/auth/logout', (req, res, next) => {
  try {
    revokeBearerToken(req.headers.authorization);
    res.status(204).end();
  } catch (err) {
    if (
      err instanceof Error &&
      ['Missing Authorization header', 'Invalid Bearer token', 'Unknown user token'].includes(err.message)
    ) {
      res.status(401).json({ error: 'Unauthorized: invalid or expired bearer token.' });
      return;
    }
    next(err);
  }
});

export default router;

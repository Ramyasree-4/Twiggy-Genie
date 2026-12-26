import { Router } from 'express';
import { z } from 'zod';
import { authenticatedSessionKey, verifyBearerToken } from '../services/authService.js';
import { executeNaturalLanguageCommand } from '../services/aiOrchestratorService.js';
import { getCities } from '../services/restaurantService.js';
import { isExplicitOrderConfirmation } from '../services/intentRouter.js';
import { store } from '../store/state.js';
import { traceMenu } from '../services/menuTrace.js';
import { traceDiet } from '../services/dietTrace.js';

const router = Router();

const commandSchema = z.object({
  command: z.string().min(1).max(500),
  provider: z.enum(['auto', 'openai', 'gemini', 'mistral', 'demo']).optional(),
  sessionId: z.string().max(100).optional(),
  selectedCity: z.string().max(100).nullable().optional(),
  confirmationId: z.string().min(1).max(200).optional(),
});

router.use((req, res, next) => {
  try {
    res.locals.userId = verifyBearerToken(req.headers.authorization);
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized: invalid or expired bearer token.' });
  }
});

router.post('/command', async (req, res) => {
  const parsed = commandSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Command text is required' });
    return;
  }
  if (
    parsed.data.selectedCity &&
    parsed.data.selectedCity !== 'All' &&
    !getCities().includes(parsed.data.selectedCity)
  ) {
    res.status(400).json({ error: `Unsupported city '${parsed.data.selectedCity}'.` });
    return;
  }
  const userId = res.locals.userId as string;
  traceDiet('assistant_http', { savedDiet: store.getUser(userId).diet });
  if (/\bmenus?\b/i.test(parsed.data.command)) {
    traceMenu('assistant_http', { command: parsed.data.command, selectedCity: parsed.data.selectedCity });
  }
  const authenticatedKey = authenticatedSessionKey(userId, req.headers.authorization);
  const chatKey = `${authenticatedKey}:${parsed.data.sessionId ?? 'default'}`;
  // Website and MCP previews are scoped to the login. Allow an explicit
  // confirmation of that shared preview when this chat has no preview of its own.
  const checkoutSessionKey = isExplicitOrderConfirmation(parsed.data.command) &&
    !store.sessionLastConfirmationId.has(chatKey) && store.sessionLastConfirmationId.has(authenticatedKey)
    ? authenticatedKey : chatKey;
  const response = await executeNaturalLanguageCommand(
    parsed.data.command,
    parsed.data.provider ?? 'auto',
    userId,
    chatKey,
    parsed.data.selectedCity ?? undefined,
    checkoutSessionKey,
    parsed.data.confirmationId
  );
  res.json(response);
});

export default router;

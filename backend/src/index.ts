import cors from 'cors';
import express from 'express';
import { z } from 'zod';
import { env } from './config/env.js';
import { DATASET_STATUS } from './data/dataset.js';
import assistantRoutes from './routes/assistant.js';
import authRoutes from './routes/auth.js';
import cartRoutes from './routes/cart.js';
import dishRoutes from './routes/dishes.js';
import mcpRoutes from './routes/mcp.js';
import ordersRoutes from './routes/orders.js';
import restaurantRoutes from './routes/restaurants.js';
import userRoutes from './routes/user.js';
import suggestionRoutes from './routes/suggestions.js';
import { tickOrderSimulator } from './services/orderService.js';
import { getProviderStatusReport, probeConfiguredProviders } from './services/aiOrchestratorService.js';
import { store } from './store/state.js';
import { closeConfiguredStorage, initializeConfiguredStorage } from './db/storage.js';
import { isPostgresError } from './db/postgres.js';

const app = express();

// Render terminates the public connection at one trusted proxy hop. This lets
// the per-IP evaluation-token limiter distinguish external callers there.
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

app.use(cors({ origin: env.corsOrigin }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'twiggy-genie-backend',
    demoMode: env.demoMode,
    dataset: DATASET_STATUS,
    llmConfigured: Boolean(env.geminiApiKey || env.mistralApiKey || env.openAiApiKey || env.anthropicApiKey),
    providers: {
      openai: Boolean(env.openAiApiKey),
      gemini: Boolean(env.geminiApiKey),
      mistral: Boolean(env.mistralApiKey),
    },
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/providers/status', async (req, res) => {
  if (req.query.probe === 'true') {
    await probeConfiguredProviders();
  }
  res.json(getProviderStatusReport());
});

app.use('/api', authRoutes);
app.use('/mcp', mcpRoutes);
app.use('/api/restaurants', restaurantRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/dishes', dishRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/user', userRoutes);
app.use('/api/suggestions', suggestionRoutes);
app.use('/api/assistant', assistantRoutes);

const contactSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  subject: z.string().min(2).max(150),
  message: z.string().min(5).max(2000),
});

app.post('/api/contact', (req, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all contact fields accurately.' });
    return;
  }
  const entry = {
    id: `msg-${Date.now()}`,
    ...parsed.data,
    createdAt: new Date().toISOString(),
  };
  store.contactMessages.push(entry);
  res.status(201).json({
    success: true,
    message: 'Thank you for reaching out! Your message has been recorded in Demo Mode.',
    id: entry.id,
  });
});

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (
    err.message === 'Missing Authorization header' ||
    err.message === 'Invalid Bearer token' ||
    err.message === 'Unknown user token'
  ) {
    res.status(401).json({ error: 'Unauthorized: invalid or expired bearer token.' });
    return;
  }
  if (isPostgresError(err)) {
    console.error('Unhandled PostgreSQL error.');
    res.status(500).json({ error: 'Internal server error' });
    return;
  }
  console.error('Unhandled backend error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

async function startBackend(): Promise<void> {
  try {
    await initializeConfiguredStorage();
  } catch {
    console.error('Backend startup aborted: configured storage is unavailable or not integrated.');
    await closeConfiguredStorage().catch(() => {
      console.error('Backend storage cleanup failed.');
    });
    process.exitCode = 1;
    return;
  }

  const server = app.listen(env.port, '0.0.0.0');
  let simulator: NodeJS.Timeout | undefined;
  let shuttingDown = false;

  const closeStorage = () => {
    void closeConfiguredStorage().catch(() => {
      console.error('Backend storage cleanup failed.');
    });
  };
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (simulator) clearInterval(simulator);
    if (server.listening) {
      server.close(closeStorage);
      server.closeAllConnections();
    } else {
      closeStorage();
    }
  };

  server.once('listening', () => {
    console.log('Twiggy Genie backend listening on http://localhost:' + env.port + ' (Demo Mode: ' + env.demoMode + ')');
    simulator = setInterval(() => tickOrderSimulator(20000), 5000);
  });
  server.once('error', () => {
    console.error('Backend HTTP listener failed.');
    process.exitCode = 1;
    shutdown();
  });
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

void startBackend();

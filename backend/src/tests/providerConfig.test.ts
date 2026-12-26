import assert from 'node:assert/strict';
import test from 'node:test';
import { env } from '../config/env.js';
import {
  classifyProviderError,
  executeNaturalLanguageCommand,
  getProviderStatusReport,
} from '../services/aiOrchestratorService.js';
import { createEvalUser } from '../services/authService.js';

test('Provider status report never exposes API keys', () => {
  const report = getProviderStatusReport();
  const serialized = JSON.stringify(report);
  assert.equal('openAiApiKey' in report.providers.openai, false);
  assert.equal('geminiApiKey' in report.providers.gemini, false);
  assert.equal('mistralApiKey' in report.providers.mistral, false);
  if (env.openAiApiKey) assert.equal(serialized.includes(env.openAiApiKey), false);
  if (env.geminiApiKey) assert.equal(serialized.includes(env.geminiApiKey), false);
  if (env.mistralApiKey) assert.equal(serialized.includes(env.mistralApiKey), false);
});

test('Provider success: mocked OpenAI API tool call executes and reports providerUsed=openai', async () => {
  const origFetch = globalThis.fetch;
  const origOpenAiKey = env.openAiApiKey;

  env.openAiApiKey = 'sk-test-openai-key';
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount++;
    if (callCount === 1) {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'oa-call-1',
                    type: 'function',
                    function: {
                      name: 'search_restaurants',
                      arguments: JSON.stringify({ cuisine: 'South Indian', max_price: 300 }),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              role: 'assistant',
              content: 'Found safe South Indian restaurants under ₹300 via OpenAI.',
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const { user } = createEvalUser({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 300,
    });
    const res = await executeNaturalLanguageCommand(
      'Use search_restaurants for South Indian cuisine under ₹300',
      'openai',
      user.id,
      'openai-success'
    );
    assert.equal(res.providerUsed, 'openai');
    assert.equal(res.providerError, undefined);
    assert.equal(res.toolTraces[0].tool, 'search_restaurants');
  } finally {
    globalThis.fetch = origFetch;
    env.openAiApiKey = origOpenAiKey;
  }
});

test('Provider success: mocked Mistral API tool call executes and reports providerUsed=mistral', async () => {
  const origFetch = globalThis.fetch;
  const origMistralKey = env.mistralApiKey;
  const origDefault = env.defaultAiProvider;

  env.mistralApiKey = 'test-mistral-secret-key';
  env.defaultAiProvider = 'auto';

  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount++;
    if (callCount === 1) {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'call-1',
                    type: 'function',
                    function: {
                      name: 'search_restaurants',
                      arguments: JSON.stringify({ cuisine: 'South Indian', max_price: 300 }),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              role: 'assistant',
              content: 'Found safe South Indian restaurants under ₹300 via Mistral.',
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const { user } = createEvalUser({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 300,
    });
    const res = await executeNaturalLanguageCommand(
      'Use search_restaurants for South Indian cuisine under ₹300',
      'mistral',
      user.id,
      'prov-success'
    );
    assert.equal(res.providerUsed, 'mistral');
    assert.equal(res.providerError, undefined);
    assert.equal(res.toolTraces[0].tool, 'search_restaurants');
  } finally {
    globalThis.fetch = origFetch;
    env.mistralApiKey = origMistralKey;
    env.defaultAiProvider = origDefault;
  }
});

test('Provider failure & intentional Demo Mode fallback: surfaces clear error and redacts secrets', async () => {
  const origFetch = globalThis.fetch;
  const origMistralKey = env.mistralApiKey;
  const origFallback = env.allowDemoFallback;

  env.mistralApiKey = 'super-secret-mistral-token-123';
  env.allowDemoFallback = true;

  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({ error: `Billing required for ${env.mistralApiKey}` }),
      { status: 402, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  try {
    const { user } = createEvalUser({
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 300,
    });
    const res = await executeNaturalLanguageCommand(
      'Use search_restaurants for open South Indian cuisine under ₹300',
      'mistral',
      user.id,
      'prov-fallback'
    );
    assert.equal(res.providerUsed, 'demo');
    assert.equal(res.fallbackFrom, 'mistral');
    assert.match(res.providerNotice || '', /402|Demo Mode/i);
    assert.equal((res.providerNotice || '').includes('super-secret-mistral-token-123'), false);
  } finally {
    globalThis.fetch = origFetch;
    env.mistralApiKey = origMistralKey;
    env.allowDemoFallback = origFallback;
  }
});

test('When ALLOW_DEMO_FALLBACK=false and provider fails, returns explicit providerError without faking success', async () => {
  const origFetch = globalThis.fetch;
  const origGeminiKey = env.geminiApiKey;
  const origFallback = env.allowDemoFallback;

  env.geminiApiKey = 'secret-gemini-key-xyz';
  env.allowDemoFallback = false;

  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({ error: { code: 403, message: 'Billing not enabled' } }),
      { status: 403, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  try {
    const { user } = createEvalUser({
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 300,
    });
    const res = await executeNaturalLanguageCommand(
      'Use search_restaurants for South Indian cuisine',
      'gemini',
      user.id,
      'prov-no-fallback'
    );
    assert.equal(res.providerError, true);
    assert.equal(res.fallbackFrom, 'gemini');
    assert.equal(res.toolTraces.length, 0);
    assert.match(res.reply, /failed|403/i);
  } finally {
    globalThis.fetch = origFetch;
    env.geminiApiKey = origGeminiKey;
    env.allowDemoFallback = origFallback;
  }
});

test('classifyProviderError distinguishes auth/expired (401) from insufficient credits (429) and billing (402)', () => {
  const authErr = classifyProviderError(401, 'Incorrect API key provided or expired');
  assert.equal(authErr.category, 'auth_invalid_or_expired');

  const creditErr = classifyProviderError(
    429,
    'You have no credits remaining. credit_balance_exhausted / insufficient_quota'
  );
  assert.equal(creditErr.category, 'insufficient_credits');

  const billingErr = classifyProviderError(
    402,
    'You need a subscription to access this API. billing_no_api_budget_configured'
  );
  assert.equal(billingErr.category, 'billing_required');
});

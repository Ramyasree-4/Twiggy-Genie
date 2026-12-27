import assert from 'node:assert/strict';
import test from 'node:test';
import { env } from '../config/env.js';
import {
  classifyProviderError,
  executeNaturalLanguageCommand,
  getProviderStatusReport,
  probeConfiguredProviders,
  PROVIDER_REQUEST_TIMEOUT_MS,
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

test('Mistral configuration detection reports only presence and configured model', () => {
  const originalKey = env.mistralApiKey;
  const originalModel = env.mistralModel;
  try {
    env.mistralApiKey = '';
    env.mistralModel = 'mistral-small-latest';
    assert.deepEqual(getProviderStatusReport().providers.mistral, {
      configured: false, model: 'mistral-small-latest', status: 'unconfigured',
    });
    env.mistralApiKey = 'test-key-never-print';
    const configured = getProviderStatusReport().providers.mistral;
    assert.equal(configured.configured, true);
    assert.equal(configured.model, 'mistral-small-latest');
    assert.notEqual(configured.status, 'unconfigured');
    assert.equal(JSON.stringify(getProviderStatusReport()).includes('test-key-never-print'), false);
  } finally {
    env.mistralApiKey = originalKey;
    env.mistralModel = originalModel;
  }
});

test('Mistral missing key fails clearly without making a provider request', async () => {
  const originalKey = env.mistralApiKey;
  const originalFallback = env.allowDemoFallback;
  const originalFetch = globalThis.fetch;
  env.mistralApiKey = '';
  env.allowDemoFallback = false;
  let called = false;
  globalThis.fetch = (async () => { called = true; throw new Error('Unexpected fetch'); }) as typeof fetch;
  try {
    const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const result = await executeNaturalLanguageCommand('Use search_restaurants for South Indian cuisine under ₹300', 'mistral', user.id, 'mistral-no-key');
    assert.equal(called, false);
    assert.equal(result.providerError, true);
    assert.equal(result.fallbackFrom, 'mistral');
    assert.match(result.reply, /API key is not configured/i);
  } finally {
    globalThis.fetch = originalFetch;
    env.mistralApiKey = originalKey;
    env.allowDemoFallback = originalFallback;
  }
});

test('OpenAI, Gemini and Mistral calls receive the same bounded timeout and handle timeout/cancellation safely', async () => {
  const originalFetch = globalThis.fetch;
  const originalKeys = { openai: env.openAiApiKey, gemini: env.geminiApiKey, mistral: env.mistralApiKey };
  const originalFallback = env.allowDemoFallback;
  env.openAiApiKey = 'openai-timeout-test-secret';
  env.geminiApiKey = 'gemini-timeout-test-secret';
  env.mistralApiKey = 'mistral-timeout-test-secret';
  env.allowDemoFallback = false;
  const seenSignals: AbortSignal[] = [];
  globalThis.fetch = (async (_input, init) => {
    assert.ok(init?.signal instanceof AbortSignal);
    seenSignals.push(init.signal);
    throw new DOMException('Provider request timed out', 'TimeoutError');
  }) as typeof fetch;
  try {
    for (const provider of ['openai', 'gemini', 'mistral'] as const) {
      const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 500 });
      const result = await executeNaturalLanguageCommand(
        'Use search_restaurants for South Indian cuisine', provider, user.id, `timeout-${provider}`,
      );
      assert.equal(result.providerError, true, `${provider} timeout is reported as provider failure`);
      assert.doesNotMatch(JSON.stringify(result), /openai-timeout-test-secret|gemini-timeout-test-secret|mistral-timeout-test-secret/);
    }
    assert.equal(seenSignals.length, 4);
    assert.equal(PROVIDER_REQUEST_TIMEOUT_MS, 30_000);

    globalThis.fetch = (async (_input, init) => {
      assert.ok(init?.signal instanceof AbortSignal);
      throw new DOMException('Request cancelled', 'AbortError');
    }) as typeof fetch;
    env.openAiApiKey = 'openai-cancel-test-secret';
    const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 500 });
    const cancelled = await executeNaturalLanguageCommand(
      'Use search_restaurants for South Indian cuisine', 'openai', user.id, 'provider-cancel-test',
    );
    assert.equal(cancelled.providerError, true);
    assert.doesNotMatch(JSON.stringify(cancelled), /openai-cancel-test-secret/);
  } finally {
    globalThis.fetch = originalFetch;
    env.openAiApiKey = originalKeys.openai;
    env.geminiApiKey = originalKeys.gemini;
    env.mistralApiKey = originalKeys.mistral;
    env.allowDemoFallback = originalFallback;
  }
});

test('provider status probes bound OpenAI, Gemini and Mistral requests and contain failures', async () => {
  const originalFetch = globalThis.fetch;
  const originalKeys = { openai: env.openAiApiKey, gemini: env.geminiApiKey, mistral: env.mistralApiKey };
  env.openAiApiKey = 'openai-probe-test-secret';
  env.geminiApiKey = 'gemini-probe-test-secret';
  env.mistralApiKey = 'mistral-probe-test-secret';
  const signals: AbortSignal[] = [];
  globalThis.fetch = (async (_input, init) => {
    assert.ok(init?.signal instanceof AbortSignal);
    signals.push(init.signal);
    return new Response('provider unavailable', { status: 503 });
  }) as typeof fetch;
  try {
    await probeConfiguredProviders();
    assert.equal(signals.length, 3, 'all configured provider status checks run');
    const report = getProviderStatusReport();
    assert.equal(report.providers.openai.status, 'error');
    assert.equal(report.providers.gemini.status, 'error');
    assert.equal(report.providers.mistral.status, 'error');
    assert.doesNotMatch(JSON.stringify(report), /openai-probe-test-secret|gemini-probe-test-secret|mistral-probe-test-secret/);

    globalThis.fetch = (async (_input, init) => {
      assert.ok(init?.signal instanceof AbortSignal);
      throw new DOMException('Probe timed out', 'TimeoutError');
    }) as typeof fetch;
    await probeConfiguredProviders();
    const timedOut = getProviderStatusReport();
    assert.equal(timedOut.providers.openai.status, 'error');
    assert.equal(timedOut.providers.gemini.status, 'error');
    assert.equal(timedOut.providers.mistral.status, 'error');
    assert.doesNotMatch(JSON.stringify(timedOut), /openai-probe-test-secret|gemini-probe-test-secret|mistral-probe-test-secret/);
  } finally {
    globalThis.fetch = originalFetch;
    env.openAiApiKey = originalKeys.openai;
    env.geminiApiKey = originalKeys.gemini;
    env.mistralApiKey = originalKeys.mistral;
  }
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

test('auto provider uses OpenAI first and does not call Mistral after OpenAI success', async () => {
  const originalFetch = globalThis.fetch;
  const keys = { openai: env.openAiApiKey, mistral: env.mistralApiKey, provider: env.defaultAiProvider };
  env.openAiApiKey = 'test-openai-primary'; env.mistralApiKey = 'test-mistral-fallback'; env.defaultAiProvider = 'auto';
  let openAiCalls = 0; let mistralCalls = 0;
  globalThis.fetch = (async (input) => {
    if (String(input).includes('api.openai.com')) { openAiCalls++; return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'OpenAI primary answered.' } }] }), { status: 200 }); }
    if (String(input).includes('api.mistral.ai')) mistralCalls++;
    throw new Error('Unexpected provider request');
  }) as typeof fetch;
  try {
    const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const result = await executeNaturalLanguageCommand('Use search_restaurants for South Indian cuisine under ₹300', 'auto', user.id, 'openai-primary-success');
    assert.equal(result.providerUsed, 'openai'); assert.equal(openAiCalls, 1); assert.equal(mistralCalls, 0);
  } finally { globalThis.fetch = originalFetch; env.openAiApiKey = keys.openai; env.mistralApiKey = keys.mistral; env.defaultAiProvider = keys.provider; }
});

test('retryable OpenAI failure falls back to Mistral', async () => {
  const originalFetch = globalThis.fetch;
  const keys = { openai: env.openAiApiKey, mistral: env.mistralApiKey, provider: env.defaultAiProvider };
  env.openAiApiKey = 'test-openai-primary'; env.mistralApiKey = 'test-mistral-fallback'; env.defaultAiProvider = 'auto';
  let openAiCalls = 0; let mistralCalls = 0;
  globalThis.fetch = (async (input) => {
    if (String(input).includes('api.openai.com')) { openAiCalls++; return new Response('temporary outage', { status: 503 }); }
    if (String(input).includes('api.mistral.ai')) { mistralCalls++; return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Mistral fallback answered.' } }] }), { status: 200 }); }
    throw new Error('Unexpected provider request');
  }) as typeof fetch;
  try {
    const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const result = await executeNaturalLanguageCommand('Use search_restaurants for South Indian cuisine under ₹300', 'auto', user.id, 'openai-retryable-fallback');
    assert.equal(result.providerUsed, 'mistral'); assert.equal(result.fallbackFrom, 'openai'); assert.equal(openAiCalls, 1); assert.equal(mistralCalls, 1);
  } finally { globalThis.fetch = originalFetch; env.openAiApiKey = keys.openai; env.mistralApiKey = keys.mistral; env.defaultAiProvider = keys.provider; }
});

test('non-retryable OpenAI failure does not call Mistral', async () => {
  const originalFetch = globalThis.fetch;
  const keys = { openai: env.openAiApiKey, mistral: env.mistralApiKey, provider: env.defaultAiProvider };
  env.openAiApiKey = 'test-openai-primary'; env.mistralApiKey = 'test-mistral-fallback'; env.defaultAiProvider = 'auto';
  let mistralCalls = 0;
  globalThis.fetch = (async (input) => {
    if (String(input).includes('api.openai.com')) return new Response('invalid credentials', { status: 401 });
    if (String(input).includes('api.mistral.ai')) mistralCalls++;
    throw new Error('Unexpected provider request');
  }) as typeof fetch;
  try {
    const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const result = await executeNaturalLanguageCommand('Use search_restaurants for South Indian cuisine under ₹300', 'auto', user.id, 'openai-nonretryable');
    assert.equal(result.providerError, true); assert.equal(result.providerUsed, 'demo'); assert.equal(mistralCalls, 0);
    assert.doesNotMatch(JSON.stringify(result), /test-openai-primary|test-mistral-fallback/);
  } finally { globalThis.fetch = originalFetch; env.openAiApiKey = keys.openai; env.mistralApiKey = keys.mistral; env.defaultAiProvider = keys.provider; }
});

test('both providers failing returns a safe error without credentials', async () => {
  const originalFetch = globalThis.fetch;
  const keys = { openai: env.openAiApiKey, mistral: env.mistralApiKey, provider: env.defaultAiProvider };
  const originalFallback = env.allowDemoFallback;
  env.openAiApiKey = 'test-openai-primary'; env.mistralApiKey = 'test-mistral-fallback'; env.defaultAiProvider = 'auto'; env.allowDemoFallback = false;
  globalThis.fetch = (async (input) => String(input).includes('api.openai.com')
    ? new Response('temporarily unavailable', { status: 503 })
    : new Response('temporarily unavailable', { status: 503 })) as typeof fetch;
  try {
    const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const result = await executeNaturalLanguageCommand('Use search_restaurants for South Indian cuisine under ₹300', 'auto', user.id, 'both-providers-fail');
    assert.equal(result.providerError, true); assert.match(result.reply, /both configured AI providers/i);
    assert.doesNotMatch(JSON.stringify(result), /test-openai-primary|test-mistral-fallback/);
  } finally { globalThis.fetch = originalFetch; env.openAiApiKey = keys.openai; env.mistralApiKey = keys.mistral; env.defaultAiProvider = keys.provider; env.allowDemoFallback = originalFallback; }
});

test('provider exhaustion enters explicitly labeled Demo Mode when enabled', async () => {
  const originalFetch = globalThis.fetch;
  const keys = { openai: env.openAiApiKey, mistral: env.mistralApiKey, provider: env.defaultAiProvider, fallback: env.allowDemoFallback };
  env.openAiApiKey = 'test-openai-primary'; env.mistralApiKey = 'test-mistral-fallback'; env.defaultAiProvider = 'auto'; env.allowDemoFallback = true;
  globalThis.fetch = async () => new Response('temporarily unavailable', { status: 503 });
  try {
    const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const result = await executeNaturalLanguageCommand('Use search_restaurants for South Indian cuisine under ₹300', 'auto', user.id, 'provider-exhaustion-demo');
    assert.equal(result.providerUsed, 'demo'); assert.equal(result.providerError, undefined);
    assert.equal(result.fallbackFrom, 'openai');
    assert.match(result.providerNotice || '', /Demo Mode.*No LLM provider/i);
    assert.doesNotMatch(JSON.stringify(result), /test-openai-primary|test-mistral-fallback/);
  } finally { globalThis.fetch = originalFetch; env.openAiApiKey = keys.openai; env.mistralApiKey = keys.mistral; env.defaultAiProvider = keys.provider; env.allowDemoFallback = keys.fallback; }
});

test('OpenAI failure after a tool call suppresses fallback to prevent duplicate side effects', async () => {
  const originalFetch = globalThis.fetch;
  const keys = { openai: env.openAiApiKey, mistral: env.mistralApiKey, provider: env.defaultAiProvider };
  env.openAiApiKey = 'test-openai-primary'; env.mistralApiKey = 'test-mistral-fallback'; env.defaultAiProvider = 'auto';
  let openAiCalls = 0; let mistralCalls = 0;
  globalThis.fetch = (async (input) => {
    if (String(input).includes('api.openai.com')) {
      openAiCalls++;
      if (openAiCalls === 1) return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'add-once', type: 'function', function: { name: 'search_restaurants', arguments: JSON.stringify({ cuisine: 'South Indian', max_price: 300 }) } }] } }] }), { status: 200 });
      return new Response('temporary outage after tool call', { status: 503 });
    }
    if (String(input).includes('api.mistral.ai')) mistralCalls++;
    throw new Error('Unexpected provider request');
  }) as typeof fetch;
  try {
    const { user } = createEvalUser({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 2000 });
    const before = (await executeNaturalLanguageCommand('Tell me about a restaurant in Bengaluru', 'demo', user.id, 'side-effect-once')).cart.itemCount;
    const result = await executeNaturalLanguageCommand('Use search_restaurants for South Indian cuisine under ₹300', 'auto', user.id, 'side-effect-once');
    assert.equal(result.providerError, true); assert.equal(openAiCalls, 2); assert.equal(mistralCalls, 0);
    assert.equal(result.cart.itemCount, before); assert.match(result.providerNotice || '', /retry suppressed/i);
  } finally { globalThis.fetch = originalFetch; env.openAiApiKey = keys.openai; env.mistralApiKey = keys.mistral; env.defaultAiProvider = keys.provider; }
});

test('Provider cannot turn a rejected unsafe tool call into a successful claim', async () => {
  const origFetch = globalThis.fetch;
  const origOpenAiKey = env.openAiApiKey;
  const origFallback = env.allowDemoFallback;
  env.openAiApiKey = 'sk-test-openai-key';
  env.allowDemoFallback = false;
  let callCount = 0;
  globalThis.fetch = (async () => {
    callCount++;
    if (callCount === 1) {
      return new Response(JSON.stringify({ choices: [{ message: {
        role: 'assistant', content: null, tool_calls: [{ id: 'unsafe-call', type: 'function',
          function: { name: 'add_to_cart', arguments: '{malformed json' } }],
      } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ choices: [{ message: {
      role: 'assistant', content: 'Added successfully. Your order is ready.',
    } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;

  try {
    const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 300 });
    const res = await executeNaturalLanguageCommand(
      'Use search_restaurants for South Indian cuisine under ₹300', 'openai', user.id, 'unsafe-provider-call'
    );
    assert.equal(res.providerUsed, 'openai');
    assert.equal(res.toolTraces.length, 1);
    assert.equal(res.toolTraces[0].tool, 'add_to_cart');
    assert.match(JSON.stringify(res.toolTraces[0].result), /explicit cart change is required/i);
    assert.match(res.reply, /couldn't complete that action/i);
    assert.doesNotMatch(res.reply, /added successfully|order is ready/i);
    assert.equal(res.cart.itemCount, 0);
  } finally {
    globalThis.fetch = origFetch;
    env.openAiApiKey = origOpenAiKey;
    env.allowDemoFallback = origFallback;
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

test('Mistral invalid-key response is redacted and does not become a success', async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = env.mistralApiKey;
  const originalFallback = env.allowDemoFallback;
  env.mistralApiKey = 'test-invalid-mistral-key';
  env.allowDemoFallback = false;
  globalThis.fetch = (async () => new Response(
    JSON.stringify({ message: `Invalid API key ${env.mistralApiKey}` }),
    { status: 401, headers: { 'Content-Type': 'application/json' } },
  )) as typeof fetch;
  try {
    const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const result = await executeNaturalLanguageCommand('Use search_restaurants for South Indian cuisine under ₹300', 'mistral', user.id, 'mistral-invalid-key');
    assert.equal(result.providerError, true);
    assert.equal(result.fallbackFrom, 'mistral');
    assert.match(result.reply, /401|invalid|failed/i);
    assert.doesNotMatch(JSON.stringify(result), /test-invalid-mistral-key/);
  } finally {
    globalThis.fetch = originalFetch;
    env.mistralApiKey = originalKey;
    env.allowDemoFallback = originalFallback;
  }
});

test('Malformed Mistral response fails safely and cannot claim tool completion', async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = env.mistralApiKey;
  const originalFallback = env.allowDemoFallback;
  env.mistralApiKey = 'test-mistral-key';
  env.allowDemoFallback = false;
  globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [] }), {
    status: 200, headers: { 'Content-Type': 'application/json' },
  })) as typeof fetch;
  try {
    const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const result = await executeNaturalLanguageCommand('Use search_restaurants for South Indian cuisine under ₹300', 'mistral', user.id, 'mistral-malformed');
    assert.equal(result.providerError, true);
    assert.equal(result.fallbackFrom, 'mistral');
    assert.equal(result.toolTraces.length, 0);
    assert.match(result.reply, /malformed response/i);
    assert.doesNotMatch(result.reply, /completed tool calls|successfully/i);
  } finally {
    globalThis.fetch = originalFetch;
    env.mistralApiKey = originalKey;
    env.allowDemoFallback = originalFallback;
  }
});

test('Mistral timeout is handled as a provider failure without claiming completion', async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = env.mistralApiKey;
  const originalFallback = env.allowDemoFallback;
  env.mistralApiKey = 'test-mistral-key';
  env.allowDemoFallback = false;
  let gotAbortSignal = false;
  globalThis.fetch = (async (_input, init) => {
    gotAbortSignal = init?.signal instanceof AbortSignal;
    throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  }) as typeof fetch;
  try {
    const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const result = await executeNaturalLanguageCommand('Use search_restaurants for South Indian cuisine under ₹300', 'mistral', user.id, 'mistral-timeout');
    assert.equal(gotAbortSignal, true);
    assert.equal(result.providerError, true);
    assert.equal(result.fallbackFrom, 'mistral');
    assert.match(result.reply, /timeout|aborted/i);
    assert.equal(result.toolTraces.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    env.mistralApiKey = originalKey;
    env.allowDemoFallback = originalFallback;
  }
});

test('Real Mistral API integration (opt-in, not mocked)', {
  skip: process.env.MISTRAL_LIVE_TEST !== '1' || !env.mistralApiKey
    ? 'Set MISTRAL_API_KEY and MISTRAL_LIVE_TEST=1 to call the live Mistral API.'
    : false,
}, async () => {
  const { user } = createEvalUser({ diet: 'veg', allergens: [], city: 'Hyderabad', budget: 500 });
  const result = await executeNaturalLanguageCommand(
    'Use search_restaurants for South Indian cuisine under ₹300 in Hyderabad',
    'mistral', user.id, 'mistral-live-integration',
  );
  assert.equal(result.providerUsed, 'mistral');
  assert.equal(result.providerError, undefined);
  assert.ok(result.toolTraces.some(trace => trace.tool === 'search_restaurants'));
  assert.doesNotMatch(JSON.stringify(result), /Bearer\s+\S+|mistral.*key/i);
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

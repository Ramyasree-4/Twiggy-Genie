import { env } from '../config/env.js';
import type { ChatTurn } from '../store/state.js';

export type ChatProvider = 'auto' | 'openai' | 'gemini' | 'mistral' | 'demo';

export function isGeneralConversation(text: string, previousGeneral: boolean): boolean {
  const t = text.trim().toLowerCase();
  if (/^(?:hello|hi|hey|help me|anything)[.!? ]*$/.test(t)) return true;
  if (/^(?:how (?:do|can|to)|explain how)\b.*\b(?:add|remove|view|checkout|place|confirm)\b.*\b(?:cart|order|checkout)\b/.test(t)) return true;
  if (/^(?:yes|no|confirm|confirmed|i confirm|i agree|agree|not now|no thanks)[.! ]*$/.test(t)) return false;
  if (/^(?:track|cancel)\s+(?:it|that)[.!? ]*$/.test(t)) return false;
  if (/^(?:what is (?:a|an|the concept of)|explain (?:the concept of|how)|how does)\b/.test(t) &&
      !/\b(?:my|our|this|that|R\d{3,6}|D\d{4}|find|search|add to|place an)\b/i.test(t)) return true;
  if (/^(?:what (?:is|are)|why|explain|define|describe|compare|how (?:do|to|can))\b/.test(t) &&
      !/\b(?:my|our|current|selected|this|that)\s+(?:cart|order|menu|restaurant|dish)\b|\b(?:restaurants?|dishes|menu)\s+(?:for|in|near)\b|\b(?:find|search|recommend|list|add to|place|cancel|track|checkout|preview|dataset|cuisines)\b|\b[dr]\d{3,6}\b/i.test(t)) return true;
  if (/\b(?:cart|checkout|preview_order|place_order|track_order|cancel_order|add_to_cart|view_cart|confirmation_id)\b/.test(t)) return false;
  if (/\b(?:order|place|cancel|track|buy|add|remove|replace|clear|show|find|search|recommend|list|browse)\b/.test(t) &&
      /\b(?:restaurant|restaurants|menu|menus|dish|dishes|food|meal|meals|cart|order|biryani|dosa|chicken|paneer|pizza|curry|food|checkout|veg|vegetarian|jain|nonveg)\b|\b[dr]\d{3,6}\b/.test(t)) return false;
  if (/^(?:show (?:me )?more|add (?:one|two|three|four|five|\d+)|what about (?:chicken|paneer|veg|biryani))\b/.test(t)) return previousGeneral && /^show (?:me )?more\b/.test(t);
  if (/\b(?:restaurant|restaurants|menu|menus|cart|checkout|order|ordering|dish|dishes|cuisine|cuisines|dataset|allerg(?:y|ies)|diet|jain|eggetarian|nonveg|select|choose)\b/.test(t)) return false;
  if (/^(?:what|why|how|when|where|who|which|explain|describe|define|tell me|can you|could you|write|give me|help me|calculate|solve|teach|compare)\b/.test(t)) return true;
  return previousGeneral || /[?]$/.test(t);
}

const offlineTopics: Array<{ pattern: RegExp; answer: string; example?: string }> = [
  { pattern: /\bpython\b/i, answer: 'Python is a general-purpose programming language known for readable syntax. It supports procedural, object-oriented and functional programming.', example: 'For example, a Python loop can print numbers with `for n in range(3): print(n)`.' },
  { pattern: /\bjavascript\b/i, answer: 'JavaScript is a programming language widely used in web browsers and on servers through runtimes such as Node.js.', example: 'For example, `const square = n => n * n;` defines a function that squares a number.' },
  { pattern: /\brecursion\b/i, answer: 'Recursion is a technique in which a function calls itself on a smaller problem until it reaches a base case.', example: 'A factorial function can return 1 for zero and otherwise return n times factorial(n - 1).' },
  { pattern: /\bmicroservices?\b/i, answer: 'Microservices split an application into independently deployable services that communicate through APIs or messages. This can improve independent scaling while adding operational complexity.' },
  { pattern: /\bquantum computing\b/i, answer: 'Quantum computing uses qubits and operations that exploit quantum effects such as interference and entanglement. Some algorithms can solve particular problems more efficiently than known classical methods.' },
  { pattern: /\bbinary search\b/i, answer: 'Binary search finds a value in a sorted collection by repeatedly comparing it with the middle element and discarding half of the remaining range.' },
  { pattern: /\b(sql|relational database)\b/i, answer: 'SQL is a language for querying and modifying relational databases. A SELECT statement retrieves rows, and WHERE filters them.' },
  { pattern: /\b(for loop|while loop|loops)\b/i, answer: 'A loop repeats a block of code. A for loop typically iterates over a collection, while a while loop repeats while a condition remains true.' },
  { pattern: /\b(machine learning|artificial intelligence|\bai\b)\b/i, answer: 'Artificial intelligence refers to systems that perform tasks such as reasoning, perception or language processing. Machine learning is a way to build such systems by learning patterns from data.' },
  { pattern: /\bphotosynthesis\b/i, answer: 'Photosynthesis is the process plants, algae and some bacteria use to turn light energy into chemical energy. Plants use carbon dioxide and water to make sugars and release oxygen.' },
  { pattern: /\bgravity\b/i, answer: 'Gravity is the attraction associated with mass and energy. On Earth it pulls objects toward the ground, and it keeps planets in orbit around the Sun.' },
  { pattern: /\b(earth.*round|shape of (?:the )?earth)\b/i, answer: 'Earth is approximately an oblate spheroid, slightly wider at the equator than from pole to pole.' },
  { pattern: /\bcapital of france\b/i, answer: 'The capital of France is Paris.' },
  { pattern: /\bcapital of india\b/i, answer: 'The capital of India is New Delhi.' },
  { pattern: /\bcapital of japan\b/i, answer: 'The capital of Japan is Tokyo.' },
  { pattern: /\b(healthy|sleep) habits|\bwhy.*sleep\b/i, answer: 'Sleep supports memory, mood and physical recovery. A consistent sleep schedule and a quiet, dark room can help improve sleep quality.' },
  { pattern: /\b(biryani)\b/i, answer: 'Biryani is a rice dish typically made with spices and layered or cooked with vegetables, meat or other ingredients. Recipes vary by region.' },
  { pattern: /\b(travel|packing) tips\b/i, answer: 'For a smoother trip, check entry requirements and local weather, keep important documents accessible, and leave time for delays. Which destination are you considering?' },
];

export function offlineGeneralReply(text: string, history: ChatTurn[]): string {
  if (/^how (?:do|can|to)\b.*\badd\b.*\bcart\b/i.test(text)) return 'Open a restaurant menu, choose a dish and select Add to Cart. You can review quantities on the Cart page.';
  if (/^how (?:do|can|to)\b.*\b(?:place|confirm|checkout)\b.*\border\b/i.test(text)) return 'Open Cart, continue to Checkout, review the preview and address, then select Confirm & Place Order. Orders are simulated.';
  if (/^(?:show (?:me )?(?:an? )?example|give (?:me )?(?:an? )?example)[.!? ]*$/i.test(text.trim())) {
    const previous = [...history].reverse().find(h => h.role === 'user');
    if (previous && /\b(?:write|code|function)\b/i.test(previous.text)) {
      return offlineGeneralReply(previous.text, []);
    }
  }
  if (/\b(?:write|code|function|example)\b/i.test(text) && /\bpython\b/i.test(text)) {
    if (/\brevers(?:e|ing)\b/i.test(text)) return 'In Python, slicing can reverse a string:\n\n\`\`\`python\ndef reverse_string(value):\n    return value[::-1]\n\`\`\`';
    if (/\b(?:add|sum)\b/i.test(text)) return 'A Python function can return the sum of two numbers:\n\n\`\`\`python\ndef add(a, b):\n    return a + b\n\`\`\`';
    if (/\bfactorial\b/i.test(text)) return 'For a nonnegative integer, factorial multiplies the integers from 1 through n:\n\n\`\`\`python\ndef factorial(n):\n    if n < 0:\n        raise ValueError("n must be nonnegative")\n    result = 1\n    for i in range(2, n + 1):\n        result *= i\n    return result\n\`\`\`';
  }
  if (/\b(?:write|code|function|example)\b/i.test(text) && /\bjavascript\b/i.test(text) && /\brevers(?:e|ing)\b/i.test(text)) {
    return 'In JavaScript, convert the string to an array and reverse it:\n\n\`\`\`javascript\nconst reverseString = value => Array.from(value).reverse().join("");\n\`\`\`';
  }
  const followup = /^(?:explain more|tell me more|show (?:me )?(?:an? )?example|give (?:me )?(?:an? )?example|show me more|why|how does that work)[.!? ]*$/i.test(text.trim());
  const topic = offlineTopics.find(t => t.pattern.test(text)) ||
    (followup ? [...history].reverse().filter(h => h.role === 'user').map(h => offlineTopics.find(t => t.pattern.test(h.text))).find(Boolean) : undefined);
  if (topic) return followup && topic.example ? topic.example : topic.answer;
  const arithmetic = text.trim().match(/^(?:what is |calculate |solve )?(-?\d+(?:\.\d+)?)\s*([+*×/−-])\s*(-?\d+(?:\.\d+)?)\s*[?=.!]?$/i);
  if (arithmetic) {
    const a = Number(arithmetic[1]), b = Number(arithmetic[3]), op = arithmetic[2];
    if (op === '/' && b === 0) return 'Division by zero is undefined.';
    const result = op === '+' ? a+b : op === '-' || op === '−' ? a-b : op === '/' ? a/b : a*b;
    return String(result);
  }
  if (/^(?:hello|hi|hey)[.! ]*$/i.test(text.trim())) return 'Hello! What would you like to explore?';
  if (/^(?:help me|anything)[.!? ]*$/i.test(text.trim())) return 'What topic would you like help with?';
  return 'This question needs a configured AI provider for an open-ended answer. Select Auto and add a provider API key in the backend.';
}

export async function answerGeneralConversation(
  text: string, history: ChatTurn[], selected: ChatProvider
): Promise<{ reply: string; providerUsed: Exclude<ChatProvider, 'auto'>; providerNotice?: string }> {
  const candidates: Array<'openai' | 'gemini' | 'mistral'> = ['openai', 'gemini', 'mistral'];
  const keys = { openai: env.openAiApiKey, gemini: env.geminiApiKey, mistral: env.mistralApiKey };
  const provider = selected === 'auto' ? candidates.find(p => Boolean(keys[p])) :
    selected === 'demo' ? undefined : selected;
  if (!provider || !keys[provider]) return { reply: offlineGeneralReply(text, history), providerUsed: 'demo',
    providerNotice: 'Offline demo answers are limited. Configure an AI provider for open-ended conversation.' };
  const system = 'You are Twiggy Genie, a helpful general conversational assistant. Answer the user directly, including education, coding, science and everyday questions. Use conversation context for follow-ups. Ask one useful clarification when necessary. Do not claim access to current information or take actions.';
  const turns = [...history.slice(-12), { role: 'user' as const, text }];
  try {
    let response: Response;
    if (provider === 'gemini') {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent?key=${encodeURIComponent(keys.gemini)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] },
          contents: turns.map(t => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.text }] })) })
      });
    } else {
      response = await fetch(provider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : 'https://api.mistral.ai/v1/chat/completions', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${keys[provider]}` },
        body: JSON.stringify({ model: provider === 'openai' ? env.openAiModel : env.mistralModel,
          messages: [{ role: 'system', content: system }, ...turns.map(t => ({ role: t.role, content: t.text }))] })
      });
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json() as { choices?: Array<{ message?: { content?: string } }>; candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const reply = provider === 'gemini' ? data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('\n') : data.choices?.[0]?.message?.content;
    if (!reply?.trim()) throw new Error('Empty response');
    return { reply: reply.trim(), providerUsed: provider };
  } catch {
    return { reply: offlineGeneralReply(text, history), providerUsed: 'demo',
      providerNotice: `${provider} is unavailable. The offline demo has limited answers.` };
  }
}

import { RESTAURANTS } from '../data/dataset.js';
import { findRestaurantMention } from './restaurantService.js';
import { hasMenuInspectionIntent } from './intentRouter.js';

export function requestsOpenRestaurants(text: string): boolean {
  return /\b(?:only\s+(?:currently\s+)?open|(?:currently|now|still)\s+open|open(?:\s+now)?)\s+restaurants?\b/i.test(text) &&
    !/\b(?:not|aren't|isn't)\s+(?:(?:currently|now)\s+)?open\s+restaurants?\b/i.test(text) ||
    /\b(?:exclude|hide|omit|avoid|without|no)\s+(?:any\s+)?closed\s+restaurants?\b/i.test(text) ||
    /\brestaurants?\s+(?:(?:that|which)\s+)?(?:are\s+)?(?:currently\s+|now\s+|still\s+)?open\b/i.test(text);
}

// Status is the dataset's operating flag, not an inferred opening-hours forecast.
export function restaurantStatusReply(text: string, city: string): string | undefined {
  // Allergy status and menu availability describe dishes, not restaurant hours.
  if (hasMenuInspectionIntent(text)) return undefined;
  const named = findRestaurantMention(text);
  const statusQuestion = /\b(?:is|are|whether|check|what(?:'s| is))\b/i.test(text) &&
    /\b(?:open|closed|operating\s+status|restaurant\s+status)\b/i.test(text);
  if (named && statusQuestion && !/\b(?:order|cart|checkout|add|place)\b/i.test(text)) {
    return `**${named.name}** (${named.id}, ${named.city}) is **${named.isOpen ? 'open' : 'closed'}** in the dataset.`;
  }
  if (requestsOpenRestaurants(text)) return undefined;
  const notAccepting = /\b(?:not\s+accepting|not\s+taking|aren't\s+accepting|aren't\s+taking)\s+orders\b/i.test(text);
  const unavailable = /\b(?:closed|unavailable)\b/i.test(text) || notAccepting;
  const list = /\b(?:which|what|list|show|find|display)\b[^.!?]*\b(?:closed|unavailable|open)\b[^.!?]*\brestaurants?\b/i.test(text) ||
    /\b(?:which|what|show|list|find|display)\s+(?:me\s+)?(?:the\s+)?restaurants?\s+(?:(?:that|which)\s+)?(?:(?:are|is)\s+)?(?:currently\s+|now\s+)?(?:closed|unavailable|open|not\s+accepting|not\s+taking|aren't\s+accepting|aren't\s+taking)\b/i.test(text);
  if (!list || /\b(?:add|place|checkout|cart)\b/i.test(text) || (/\border\b/i.test(text) && !notAccepting)) return undefined;
  const wantClosed = unavailable;
  if (!wantClosed && !/\b(?:which|what)\s+restaurants?\s+(?:are|is)\s+open\b/i.test(text)) return undefined;
  const all = /\b(?:all|every|six|6)\s+(?:supported\s+)?cities\b/i.test(text);
  const rows = RESTAURANTS.filter(r => (all || r.city === city) && r.isOpen === !wantClosed);
  return rows.length ? `${wantClosed ? 'Closed' : 'Open'} restaurants ${all ? 'across all cities' : `in ${city}`} (dataset status):\n` +
    rows.map(r => `• ${r.name} (${r.id}, ${r.city}) — ${r.isOpen ? 'open' : 'closed'}`).join('\n')
    : `No ${wantClosed ? 'closed' : 'open'} restaurants are listed ${all ? 'across all cities' : `in ${city}`} in the dataset.`;
}

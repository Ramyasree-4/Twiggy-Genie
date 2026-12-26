import { DietProfile } from '../types/index.js';
import { normalizeTelugu } from './telugu.js';

export type UserIntentType =
  | 'clear_cart'
  | 'cancel_order'
  | 'track_order'
  | 'confirm_order'
  | 'remove_cart_item'
  | 'update_quantity'
  | 'swap_dish'
  | 'preview_order'
  | 'view_cart'
  | 'get_menu'
  | 'add_to_cart'
  | 'search_restaurants'
  | 'clarify';

export interface ParsedIntentEntities {
  normalizedInput: string;
  intent: UserIntentType;
  sortBy?: 'cheapest' | 'best_rated';
  prohibitAnyCartMutation: boolean;
  allowReplaceCart: boolean;
  explicitDishId?: string;
  explicitRestaurantId?: string;
  explicitOrderId?: string;
}

const TELUGU_AND_TYPO_REPLACEMENTS: Array<[RegExp, string]> = [
  // Romanized Hindi. Keep negation intact before translating action phrases.
  [/\b(?:order|place\s+(?:the\s+)?order)\s+(?:mat|nahi|nahin)\s+(?:karo|karna|kar|kijiye)\b/gi, 'do not place order'],
  [/\b(add|remove|clear|cancel)\s+(?:mat|nahi|nahin)\s+(?:karo|karna|kar|kijiye)\b/gi, 'do not $1'],
  [/\b(?:cart|basket)\s+(?:mein|me)\s+(?:add\s+)?(?:kar\s+do|karo|kijiye)\b/gi, 'add to cart'],
  [/\badd\s+(?:kar\s+do|karo|kijiye)\b/gi, 'add'],
  [/\b(cart|menu)\s+(?:dikhao|dikha\s+do|dikhaiye)\b/gi, 'show $1'],
  [/\b(?:dikhao|dikha\s+do|dikhaiye)\b/gi, 'show'],
  [/\b(?:batao|bataiye)\b/gi, 'find'],
  [/\b(?:shakahari|shakaahari)\b/gi, 'vegetarian'],
  [/\b(?:mansahari|maansahari)\b/gi, 'nonveg'],
  [/\b(\d+(?:\.\d+)?)\s+(?:se\s+kam|ke\s+neeche)\b/gi, 'under $1'],
  [/\bmein\b/gi, 'in'],
  [/\bbina\s+(peanuts?|eggs?|milk|dairy|nuts?|soy|gluten)\s+(?:ke|wala|wali)\b/gi, 'no $1'],
  [/\b(?:haan|hanji|haanji)\b/gi, 'yes'],
  [/\b(?:order\s+preview|preview)\s+(?:dikhao|kar\s+do|karo)\b/gi, 'preview my order'],
  [/\b(?:order\s+confirm\s+(?:kar\s+do|karo)|confirm\s+(?:kar\s+do|karo))\b/gi, 'yes, confirm order'],
  [/\b(?:chahiye|chaahiye)\b/gi, ''],
  // Telugu Unicode locations (longest first)
  [/హైదరాబాద్(?:లో)?/g, ' Hyderabad '],
  [/బెంగళూరు(?:లో)?/g, ' Bengaluru '],
  [/చెన్నై(?:లో)?/g, ' Chennai '],
  [/ముంబై(?:లో)?/g, ' Mumbai '],
  [/ఢిల్లీ(?:లో)?/g, ' Delhi '],
  [/పూణే(?:లో)?/g, ' Pune '],
  // Telugu Unicode diet & food
  [/నాన్\s*వెజ్/g, ' nonveg '],
  [/శాకాహారం/g, ' vegetarian '],
  [/వెజ్/g, ' veg '],
  [/జైన్/g, ' jain '],
  [/బిర్యానీ(?:లు)?/g, ' biryani '],
  [/దోస(?:లు)?/g, ' dosa '],
  [/పిజ్జా(?:లు)?/g, ' pizza '],
  [/పనీర్/g, ' paneer '],
  // Telugu Unicode actions & nouns
  [/క్లియర్\s*చెయ్యి/g, ' clear '],
  [/ట్రాక్\s*చెయ్యి/g, ' track '],
  [/క్యాన్సిల్\s*చెయ్యి|రద్దు\s*చెయ్యి/g, ' cancel '],
  [/యాడ్\s*చెయ్యి|జోడించు|పెట్టు/g, ' add '],
  [/తీసెయ్యి|తొలగించు/g, ' remove '],
  [/చూపించు|చూపు/g, ' show '],
  [/వెతుకు|కనుగొను/g, ' find '],
  [/కార్ట్/g, ' cart '],
  [/ఆర్డర్/g, ' order '],
  [/మెనూ/g, ' menu '],
  [/అవును|సరే|కన్ఫర్మ్/g, ' yes '],
  [/లోపు/g, ' under '],
  [/నిమిషాల్లో|నిమిషాల\s*లోపు/g, ' min '],
  [/తక్కువ\s*ధర|చౌకైన/g, ' cheapest '],
  [/ఒకటి|ఒక/g, ' 1 '],
  [/రెండు/g, ' 2 '],
  [/మూడు/g, ' 3 '],
  [/నాలుగు/g, ' 4 '],
  [/ఐదు/g, ' 5 '],
  // Telugu-English (Tenglish)
  [/\b(?:naa?|nenu)\s+cart\b/gi, 'my cart'],
  [/\bcart\s+chupinchu\b/gi, 'show my cart'],
  [/\bclear\s+chey+i?\b|\bkhali\s+chey+i?\b/gi, 'clear'],
  [/\btrack\s+chey+i?\b/gi, 'track'],
  [/\bcancel\s+chey+i?\b/gi, 'cancel'],
  [/\badd\s+chey+(?:i|andi)?\b|\bvesey+i?\b|\bpettu\b|\bpettandi\b/gi, 'add'],
  [/\border\s+chey+(?:i|andi)?\b|\border\s+pettu\b/gi, 'order'],
  [/\bteesey+i?\b|\bteesesey\b|\bremove\s+chey+i?\b|\bdelete\s+chey+i?\b/gi, 'remove'],
  [/\bchupinchu\b|\bchupandi\b|\bchupiyandi\b|\bchudu\b/gi, 'show'],
  [/\bka?vali\b/gi, 'find'],
  [/\bavunu\b|\bsare\b|\bconfirm\s+chey+i?\b/gi, 'yes'],
  [/\blopu\b|\blopa\b/gi, 'under'],
  [/\bnimishal+o\b|\bnimishala\b/gi, 'min'],
  [/\bokati\b|\boka\b/gi, '1'],
  [/\brendu\b/gi, '2'],
  [/\bmoodu\b/gi, '3'],
  [/\bnalugu\b/gi, '4'],
  [/\baidu\b/gi, '5'],
  [/\blo\b/gi, 'in'],
  // Common spelling mistakes
  [/\bhydrabad\b|\bhyderbad\b|\bhyderabaad\b/gi, 'Hyderabad'],
  [/\bbanglore\b|\bbengalor\b|\bbangalooru\b|\bbangaluru\b/gi, 'Bengaluru'],
  [/\bchenai\b|\bchennaii\b/gi, 'Chennai'],
  [/\bmubai\b|\bmumbay\b/gi, 'Mumbai'],
  [/\bdehli\b|\bdilli\b/gi, 'Delhi'],
  [/\bbiriyani\b|\bbriyani\b/gi, 'biryani'],
  [/\bvegeterian\b|\bvegiterian\b|\bvegitarian\b/gi, 'vegetarian'],
  [/\bpanner\b|\bpanir\b/gi, 'paneer'],
  [/\bchiken\b|\bchickn\b/gi, 'chicken'],
  [/\bdhosa\b|\bdosai\b/gi, 'dosa'],
  [/\bpiza\b|\bpizzza\b/gi, 'pizza'],
];

/**
 * Normalizes Telugu, Telugu-English mixed phrases, and common typos into canonical English
 * while preserving exact IDs (D####, R###, TG-####), numbers, and prices.
 */
export function normalizeNaturalLanguageInput(raw: string): string {
  let out = normalizeTelugu(raw.trim());
  const startsWithMujhe = /^mujhe\b/i.test(out);
  for (const [pattern, replacement] of TELUGU_AND_TYPO_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  out = out.replace(/\s+/g, ' ').trim();
  if (startsWithMujhe) {
    out = out.replace(/^mujhe\s*/i, '');
    if (!/\b(?:add|show|find|order|remove|clear|cancel|preview|confirm|track)\b/i.test(out)) out = `find ${out}`;
  }
  return out;
}

// Menu filters must describe the dishes requested in this turn. Restaurant
// cuisine, comparisons and earlier searches are not menu diet filters.
export function hasMenuInspectionIntent(text: string): boolean {
  return /\b(?:menu|menus|dishes|allergens?|ingredients?|cross[\s-]*contamination|(?:peanut|allergy|allergen)\s+(?:safety|status))\b/i.test(text);
}

export function extractExplicitMenuDiet(text: string): DietProfile | undefined {
  if (/\b(?:no|without|remove|clear)\s+(?:any\s+)?(?:diet(?:ary)?\s+)?(?:diet\s+)?filter(?:s|ing)?\b/i.test(text)) return undefined;
  const diet = '(non[\\s-]*(?:veg(?:etarian)?|vegetarian)|veg(?:etarian)?|jain|egg(?:etarian|itarian))';
  const patterns = [
    new RegExp('\\b' + diet + '[\\s-]*(?:only[\\s-]*)?(?:dishes?[\\s-]*)?menu\\b', 'i'),
    new RegExp('\\b(?:only|with|of|showing|for|show|list|check|show me|list me)\\s+(?:only\\s+)?' + diet + '[\\s-]*(?:only\\s+)?(?:dishes|items|food|options)\\b', 'i'),
    /\b(?:i am|i'm)\s+(veg(?:etarian)?|jain|egg(?:etarian|itarian))\b/i,
  ];
  const match = patterns.map(pattern => pattern.exec(text)).find(Boolean);
  if (!match) return undefined;
  const value = match[1].toLowerCase().replace(/[\s-]/g, '');
  return value.startsWith('non') ? 'nonveg' : value.startsWith('egg') ? 'eggetarian' : value === 'jain' ? 'jain' : 'veg';
}

export function detectSortPreference(lower: string): 'cheapest' | 'best_rated' | undefined {
  if (/\b(?:cheapest|lowest price|budget-friendly|most affordable)\b/.test(lower)) {
    return 'cheapest';
  }
  if (/\b(?:best[- ]rated|top[- ]rated|highest[- ]rated|best restaurants?)\b/.test(lower)) {
    return 'best_rated';
  }
  return undefined;
}

export function isExplicitCartReplacement(text: string): boolean {
  return /\breplace\s+(?:(?:my|the|our|an?)\s+)?(?:(?:existing|current|whole|entire)\s+)?cart\b|\breplace\s+it\b|\b(?:clear|empty)\b[^.!?]*\breplace\b/i.test(text);
}

export function normalizeConfirmationText(text: string): string {
  return text.toLowerCase().replace(/[.,!?;:]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function isPlaceOrderCommand(text: string): boolean {
  const command = normalizeConfirmationText(text);
  return /^(?:(?:yes(?: please)?|please)\s+)?(?:place[_\s]+order|place\s+(?:my|the)\s+order|submit\s+(?:(?:my|the)\s+)?order)\b/i.test(command);
}

export function isExplicitOrderConfirmation(text: string): boolean {
  if (text.includes('?')) return false;
  const normalized = normalizeConfirmationText(text);
  if (/\b(?:do not|don't|dont|never|without|not yet|not now|no)\b/i.test(normalized)) return false;
  const affirmative = '(?:yes(?: please)?(?: i confirm| confirm| i agree)?|i confirm|confirm(?:ed)?|i agree|agree)';
  const preview = '(?: (?:the|this|my) (?:(?:checkout|order) )?preview)?';
  const placement = '(?: (?:please )?place (?:(?:my|the) )?order(?: using (?:the )?(?:latest confirmation id|confirmation id from (?:the )?latest preview))?)?';
  return new RegExp('^' + affirmative + preview + placement + '$', 'i').test(normalized) ||
    isPlaceOrderCommand(normalized);
}

export function isCheckoutConfirmationAttempt(text: string): boolean {
  return /^(?:yes(?: please)? i confirm|i confirm|confirm) (?:the|this|my) (?:(?:checkout|order) )?preview\b/i.test(
    normalizeConfirmationText(text)
  );
}

// Action words inside a description ("restaurants where I can order") do not
// authorize changes. Match commands at the start of a clause.
function withoutDescriptiveActions(text: string): string {
  return text.replace(/\b(?:where|that|which)\s+(?:I|we|you|they)\s+(?:can|could|may|might|would|should)\b[^.!?;]*/gi, ' ');
}

export function hasExplicitCartAction(text: string): boolean {
  return /(?:^|[.!?;,]\s*|\b(?:and|then)\s+)(?:(?:yes|please)\s*[, ]\s*|(?:can|could|would)\s+you\s+(?:please\s+)?)*(?:add|put|remove|delete|clear|empty|reset|replace|swap|update|increase|decrease|buy)\b|(?:^|[.!?;,]\s*|\b(?:and|then)\s+)(?:please\s+)?(?:make\s+it|set\s+(?:the\s+)?quantity|change\s+(?:the\s+)?quantity|update\s+(?:the\s+)?quantity|order\s+(?!status\b|history\b|details\b)\S)/i.test(withoutDescriptiveActions(text));
}

export function hasExplicitCheckoutRequest(text: string): boolean {
  return /(?:^|[.!?;,]\s*|\b(?:and|then)\s+)(?:please\s+)?(?:preview(?:_order)?\b|checkout\b|check\s+out\b)/i.test(withoutDescriptiveActions(text));
}

export function classifyIntentHints(
  normalizedText: string,
  hasCartItems: boolean
): Omit<ParsedIntentEntities, 'intent'> & { dietHint?: DietProfile } {
  const lower = normalizedText.toLowerCase();
  const prohibitAnyCartMutation =
    /\b(?:do not|don't|dont|never)\s+(?:add|remove|delete|update|change|clear|empty|modify)\b/.test(
      lower
    ) || /\b(?:search\s+only|only\s+search|just\s+search|just\s+show)\b/.test(lower);

  const allowReplaceCart =
    lower.includes('replace cart') ||
    lower.includes('clear and replace') ||
    lower.includes('yes, replace');

  const dishIdMatch = normalizedText.match(/\b(D\d{3,6})\b/i);
  const restIdMatch = normalizedText.match(/\b(R\d{3,6})\b/i);
  const orderIdMatch = normalizedText.match(/\b(TG-\d+)\b/i);

  return {
    normalizedInput: normalizedText,
    sortBy: detectSortPreference(lower),
    prohibitAnyCartMutation,
    allowReplaceCart,
    explicitDishId: dishIdMatch ? dishIdMatch[1].toUpperCase() : undefined,
    explicitRestaurantId: restIdMatch ? restIdMatch[1].toUpperCase() : undefined,
    explicitOrderId: orderIdMatch ? orderIdMatch[1].toUpperCase() : undefined,
  };
}

export function isExplicitViewCartPhrase(lower: string): boolean {
  return (
    /\b(?:view|show|display|check|inspect|see)\s+(?:me\s+)?(?:the\s+|my\s+)?(?:current\s+|shopping\s+)?cart\b/.test(
      lower
    ) ||
    /\bwhat(?:'s| is)\s+in\s+(?:the\s+|my\s+)?(?:current\s+|shopping\s+)?cart\b/.test(lower) ||
    /^\s*(?:my\s+)?(?:current\s+|shopping\s+)?cart\s*[?.!]*\s*$/.test(lower)
  );
}

export function isOrderHistoryRequest(text: string): boolean {
  return /\b(?:order\s+history|(?:my\s+)?(?:recent|past|previous|latest|all)\s+orders|(?:show|list|view|display|see)\s+(?:me\s+)?(?:my\s+)?orders)\b/i.test(text) &&
    !/\b(?:cancel|place|preview|add)\b/i.test(text);
}

export function isOrderTrackingRequest(text: string): boolean {
  return /^(?:please\s+)?(?:track\s+(?:(?:my|the|latest|last)\s+)?(?:order|TG-\d+)|(?:(?:show|check|what(?:'s| is))\s+(?:me\s+)?)?(?:my\s+|the\s+)?order\s+status\b|where(?:'s|\s+is)\s+my\s+order\b|(?:what(?:'s| is)|check|show)\s+(?:the\s+)?status\s+of\s+(?:my\s+|the\s+)?order\b)/i.test(text);
}

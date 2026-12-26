// Translate only recognized command vocabulary. IDs, amounts and other text pass through unchanged.
export function normalizeTelugu(text: string): string {
  const isTelugu = /[\u0C00-\u0C7F]/.test(text);
  if (!isTelugu) return text;
  const replacements: Array<[RegExp, string]> = [
    [/ఆర్డర్[\u200c\u200d]?(?:ను|ని)?\s*(?:ఇంకా\s*)?కన్ఫర్మ్\s*చేయలేదు/g, ' do not confirm order '],
    [/ఆర్డర్[\u200c\u200d]?(?:ను|ని)?\s*(?:పెట్టవద్దు|వద్దు|చేయవద్దు)/g, ' do not place order '],
    [/(?:నా\s*)?ఆర్డర్(?:\s*స్టేటస్|\s*స్థితి)\s*(?:చెప్పు|చూపించు)/g, ' track my order '],
    [/(?:నా\s*)?కార్ట్\s*(?:చూపించు|చూపు)/g, ' show my cart '],
    [/ఆర్డర్[\u200c\u200d]?(?:ను|ని)?\s*కన్ఫర్మ్\s*(?:చేయి|చేయండి|చెయ్యి)/g, ' yes, confirm order '],
    [/వెజిటేరియన్లు|వెజిటేరియన్|శాకాహారం|శాకాహార/g, ' vegetarian '],
    [/నాన్[\s-]*వెజ్/g, ' nonveg '],
    [/రెస్టారెంట్లు|రెస్టారెంట్లను|రెస్టారెంట్/g, ' restaurants '],
    [/మసాలా/g, ' masala '], [/దోసె|దోసలు|దోస/g, ' dosa '],
    [/బడ్జెట్/g, ' budget '], [/రూపాయలు|రూపాయల|రూపాయలు/g, ' '],
    [/కంటే\s*తక్కువ|లోపు/g, ' under '],
    [/నాకు|నా(?=\s)/g, ' my '],
    [/చెప్పు|చూపించు|చూపు/g, ' show '], [/కావాలి/g, ' '],
  ];
  let out = text;
  for (const [pattern, replacement] of replacements) out = out.replace(pattern, replacement);
  out = out.replace(/\s+/g, ' ').trim();
  if (/^my\s+(?:budget|cart|order)\b/i.test(out)) return out;
  out = out.replace(/^my\s+/i, '');
  if (!/\b(?:show|find|add|track|cancel|confirm|order|budget|cart|menu|preview)\b/i.test(out) && /\b(?:dosa|biryani|restaurants|pizza|paneer)\b/i.test(out)) out = `find ${out}`;
  return out;
}

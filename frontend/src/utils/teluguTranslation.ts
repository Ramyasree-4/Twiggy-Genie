// Local translations of fixed assistant phrases. Dynamic names, IDs, prices and addresses are left verbatim.
const phrases: Array<[string, string]> = [
  ['Dish results (diet: ', 'వంటకాల ఫలితాలు (ఆహార విధానం: '],
  ['No open restaurants ', 'తెరిచి ఉన్న రెస్టారెంట్లు లేవు '],
  ['No closed restaurants ', 'మూసివున్న రెస్టారెంట్లు లేవు '],
  [' placed with ', ' వద్ద ఆర్డర్ చేయబడింది '],
  ['Sorry, I cannot add ', 'క్షమించండి, జోడించలేను '],
  ['Safe restaurants in ', 'మీ ప్రాధాన్యతలకు సరిపడే రెస్టారెంట్లు: '],
  ['Closed restaurants in ', 'మూసివున్న రెస్టారెంట్లు: '],
  ['Open restaurants in ', 'తెరిచి ఉన్న రెస్టారెంట్లు: '],
  ['Your current search budget is ', 'మీ ప్రస్తుత శోధన బడ్జెట్ '],
  ['Your saved profile budget is unchanged.', 'మీ ప్రొఫైల్ బడ్జెట్ మారలేదు.'],
  ['Your cart is empty.', 'మీ కార్ట్ ఖాళీగా ఉంది.'],
  ['Your cart has no items.', 'మీ కార్ట్‌లో వస్తువులు లేవు.'],
  ['Choose a dish ID to continue.', 'కొనసాగడానికి డిష్ ID ఎంచుకోండి.'],
  ['Please specify a dish name or dish ID.', 'దయచేసి డిష్ పేరు లేదా ID చెప్పండి.'],
  ['Please confirm or update your delivery address', 'దయచేసి డెలివరీ చిరునామాను నిర్ధారించండి లేదా మార్చండి'],
  ['Reply "yes" to confirm and place your order.', 'ఆర్డర్ నిర్ధారించడానికి “yes” అని చెప్పండి.'],
  ['Reply **"yes"** to confirm and place your order.', 'ఆర్డర్ నిర్ధారించడానికి “yes” అని చెప్పండి.'],
  ['Your cart was not changed.', 'మీ కార్ట్ మారలేదు.'],
  ['Your cart and saved diet are unchanged.', 'మీ కార్ట్ మరియు సేవ్ చేసిన ఆహార ప్రాధాన్యత మారలేదు.'],
  ['Initial status:', 'ప్రారంభ స్థితి:'], ['Cart Total:', 'కార్ట్ మొత్తం:'], ['Total:', 'మొత్తం:'],
  ['Current Cart:', 'ప్రస్తుత కార్ట్:'], ['Menu dishes at ', 'మెనూలోని వంటకాలు: '],
  ['Order preview', 'ఆర్డర్ సమీక్ష'], ['Delivery address', 'డెలివరీ చిరునామా'],
  ['Delivery fee', 'డెలివరీ రుసుము'], ['Subtotal', 'ఉపమొత్తం'], ['Grand total', 'మొత్తం'],
];

export function translateTeluguReply(text: string): string {
  // Translate fixed prose only outside markdown spans containing names or identifiers.
  const statusText = text.replace(/is \*\*(open|closed)\*\* in the dataset\./g,
    (_, status: string) => status === 'open' ? 'డేటాసెట్ ప్రకారం తెరిచి ఉంది.' : 'డేటాసెట్ ప్రకారం మూసివుంది.');
  return statusText.split(/(\*\*[^\n]*?\*\*|`[^`]*`)/g).map((part, index) => {
    if (index % 2 === 1) return part;
    let translated = part;
    for (const [english, telugu] of phrases) translated = translated.split(english).join(telugu);
    return translated;
  }).join('');
}

export function teluguVoice<T extends { lang: string }>(voices: T[]): T | undefined {
  return voices.find(v => /^te(?:-|$)/i.test(v.lang));
}

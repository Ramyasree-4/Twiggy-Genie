export function isHinglish(text: string): boolean {
  return /\b(?:mujhe|chahiye|chaahiye|shakahari|mansahari|maansahari|dikhao|dikhaiye|batao|bina|haan|hanji|karo|kijiye|mein|neeche|kam)\b/i.test(text);
}

// Keep prices, IDs, restrictions and tool results intact in the original reply.
export function localizeHinglishReply(reply: string): string {
  if (reply.startsWith('Added ')) return 'Cart update ho gaya.\n\n' + reply;
  if (reply.startsWith('Dish results')) return 'Yeh options aapki saved preferences ke hisaab se hain.\n\n' + reply;
  if (reply.startsWith('Safe restaurants')) return 'Yeh restaurant options hain.\n\n' + reply;
  if (/reply \*\*"?yes"?\*\*|confirm and place your order/i.test(reply)) {
    return reply + '\n\nOrder preview dekhkar hi confirm karein. Order abhi place nahi hua hai.';
  }
  return reply;
}

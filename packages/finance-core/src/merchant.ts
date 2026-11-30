/**
 * Prefixes that banks prepend to card and ACH descriptions. They carry no merchant identity.
 * Matched case-insensitively at the start of the description, repeatedly.
 */
const NOISE_PREFIXES = [
  /^purchase authorized on \d{1,2}\/\d{1,2}\s*/,
  /^(debit|credit) card purchase\s*/,
  /^card purchase\s*/,
  /^pos (purchase|debit)?\s*/,
  /^recurring (payment|debit)\s*/,
  /^ach (debit|credit)?\s*/,
  /^(sq|tst|sp|pp|paypal)\s*\*\s*/,
];

/**
 * Stable key identifying a merchant across slightly different bank descriptions, e.g.
 * "POS PURCHASE STARBUCKS #1234 SEATTLE" and "Starbucks #5678 Seattle" → "starbucks seattle".
 * Used for duplicate detection and category suggestions; not for display.
 */
export function merchantKey(description: string): string {
  let text = description.toLowerCase().normalize('NFKC').trim();

  let changed = true;
  while (changed) {
    changed = false;
    for (const prefix of NOISE_PREFIXES) {
      const next = text.replace(prefix, '');
      if (next !== text) {
        text = next.trim();
        changed = true;
      }
    }
  }

  return text
    .replace(/[#*]?\d[\d\-/.:]*/g, ' ') // store numbers, references, dates, times
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// String helpers used by search and by the claim-matching score.
const STOPWORDS = new Set([
  'the', 'and', 'with', 'for', 'from', 'that', 'this', 'there', 'was', 'were', 'are', 'its', 'has', 'have',
  'not', 'but', 'you', 'your', 'mine', 'brand', 'name', 'inside', 'contains', 'about', 'some', 'one', 'also',
  'color', 'colour', 'near', 'left', 'think', 'sure', 'it', 'is', 'on', 'of', 'in', 'my', 'a', 'an', 'no', 'yes'
]);

// "  Blue LANYARD, cracked! " -> "blue lanyard cracked"
export function normalize(text) {
  if (typeof text !== 'string') return '';
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Very small stemmer: "stickers" -> "sticker", "keys" -> "key".
const stem = (word) => (word.length > 4 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);

// Unique meaningful words of a text, in order of first appearance.
export function keywords(text) {
  const words = normalize(text)
    .split(' ')
    .filter((w) => w.length >= 3 || /^\d+$/.test(w))
    .filter((w) => !STOPWORDS.has(w))
    .map(stem);
  return [...new Set(words)];
}

export const isBlank = (value) => typeof value !== 'string' || value.trim().length === 0;

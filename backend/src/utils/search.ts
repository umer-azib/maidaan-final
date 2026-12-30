const simplify = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** True when every word of the search appears somewhere in the texts, in any order. */
export function matchesSearch(texts: (string | null | undefined)[], search: string): boolean {
  const all = simplify(texts.filter(Boolean).join(' '));
  return simplify(search).split(' ').every((word) => all.includes(word));
}

/** "Gulberg|Model Town" becomes a list. Null when it is not a valid choice. */
export function parseAreas(value: unknown): string[] | null {
  if (typeof value !== 'string' || value.length > 1000) return null;
  const areas = value.split('|').map((area) => area.trim()).filter(Boolean);
  return areas.length <= 20 ? areas : null;
}

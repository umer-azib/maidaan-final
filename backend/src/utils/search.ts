const simplify = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** True when every word of the search appears somewhere in the texts, in any order. */
export function matchesSearch(texts: (string | null | undefined)[], search: string): boolean {
  const all = simplify(texts.filter(Boolean).join(' '));
  return simplify(search).split(' ').every((word) => all.includes(word));
}

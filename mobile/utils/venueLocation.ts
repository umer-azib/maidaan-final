/** Match mapPosition is a presentation percentage, never a geographic coordinate. */
export function formatLahoreArea(area: string) {
  const trimmed = area.trim();
  if (!trimmed) return "Lahore";
  return /\blahore\b/i.test(trimmed) ? trimmed : `${trimmed}, Lahore`;
}

export function venueMapUrl(name: string, area: string) {
  const query = [name.trim(), formatLahoreArea(area), "Pakistan"]
    .filter(Boolean)
    .join(", ");
  return `https://www.openstreetmap.org/search?query=${encodeURIComponent(query)}` as const;
}

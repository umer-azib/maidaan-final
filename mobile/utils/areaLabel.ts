/** "Gulberg, Gulberg" and "Gulberg Arena, Gulberg" repeat the area; show it once. */
export function placeLabel(...parts: (string | null | undefined)[]): string {
  const shown: string[] = [];
  for (const part of parts.flatMap((p) => (p ?? '').split(',')).map((p) => p.trim()).filter(Boolean)) {
    if (!shown.some((item) => item.toLowerCase() === part.toLowerCase())) shown.push(part);
  }
  return shown.join(', ');
}

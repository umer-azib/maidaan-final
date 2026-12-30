/** Shown for seeded venues instead of a verification claim. */
export const DEMO_LISTING = 'Demo listing. Prices and times are for demonstration.';

/** Made-up numbers such as +92 0000000012 are never shown as a way to reach a venue. */
export function realPhone(number: string | null | undefined): string | null {
  const digits = (number ?? '').replace(/\D/g, '');
  return digits.length < 7 || /(\d)\1{6,}/.test(digits) ? null : number!.trim();
}

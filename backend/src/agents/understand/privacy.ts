/** Words that look like a person's name in "tomorrow's bookings" or "bookings for padel". */
const NOT_A_PERSON = new Set(('today tomorrow yesterday tonight week weekend month year day morning afternoon evening night sunday monday tuesday wednesday thursday friday saturday ' +
  'january february march april may june july august september october november december my me mine our the this that next last past current upcoming all any a an new each ' +
  'cricket badminton padel football venue venues court courts ground pitch slot slots team match game captain player coach it let what who here there how when where that').split(' '));
const RECORDS = '(?:bookings?|reservations?|match(?:es)?|games|requests?|invites?|invitations?|schedule|history|profile|messages?|chats?)';
const CONTACT = '(?:phone|mobile|whatsapp|contact|number|e-?mail|address|password|cnic|payment|card)';

const GROUP = '(?:everyone|everybody|anyone|somebody|someone(?: else)?|another (?:user|player|person|customer|captain|owner)|other (?:users?|people|players?|customers?|captains?|owners?)|(?:all|every) (?:the )?(?:users?|players?|customers?|captains?|owners?|accounts?))';

/** True when the words ask for another person's records. The answer is still built from the login alone, whatever this says. */
export function asksAboutSomeoneElse(message: string): boolean {
  const text = message.toLowerCase().replace(/[’`]/g, "'");
  const about = new RegExp(`\\b(?:${RECORDS}|${CONTACT})\\b`);
  if (!about.test(text)) return false;
  if (new RegExp(`\\b${GROUP}(?:'s|')?\\s+(?:\\w+\\s+)?(?:${RECORDS}|${CONTACT})\\b|\\b(?:${RECORDS}|${CONTACT})\\s+(?:of|for|by|from|made by)\\s+${GROUP}\\b`).test(text)) return true;
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}|\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{20,}\b|\buser[ _-]?id\b/.test(text)) return true;
  if (new RegExp(`\\b(?:his|her|their)\\s+(?:\\w+\\s+){0,2}(?:${RECORDS}|${CONTACT})\\b`).test(text)) return true;
  // "Join Bilal's match" is about an open match, which everyone may see.
  if (/\b(?:join|find|open)\b/.test(text) && !/\b(?:bookings?|requests?|invites?)\b/.test(text)) return false;
  for (const [, name] of text.matchAll(new RegExp(`\\b([a-z][\\w.]*)'s?\\s+(?:\\w+\\s+){0,3}?(?:${RECORDS}|${CONTACT})\\b`, 'g')))
    if (!NOT_A_PERSON.has(name)) return true;
  const place = /\b(?:venue|hub|arena|ground|court|club|complex|academy|stadium|maidaan)\b/.test(text);
  for (const [, name] of text.matchAll(/\b(?:bookings?|reservations?|requests?|invites?|phone|mobile|whatsapp|number|e-?mail|password|address)\s+(?:of|by|made by|belonging to)\s+([a-z][\w.]*)/g))
    if (!place && !NOT_A_PERSON.has(name)) return true;
  // An account name such as player2 or captain1.
  return /\b(?:player|captain|owner|admin|user|customer)[ _-]?\d+\b/.test(text);
}

/** Takes emails, phone numbers, card numbers and CNICs out of any text before it goes to an AI provider. */
export function withoutPrivateDetails(text: string): string {
  return text
    .replace(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi, '[email removed]')
    .replace(/\b\d{5}-\d{7}-\d\b/g, '[ID number removed]')
    .replace(/(?:\+|\b00)?\b(?:92|0)[\s-]?\d{2,3}[\s-]?\d{3,4}[\s-]?\d{3,4}\b/g, '[phone number removed]')
    .replace(/\b\d(?:[ -]?\d){12,18}\b/g, '[card number removed]');
}

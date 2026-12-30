/** Link previews need the picture's full address. Vercel gives the site's address while it builds. */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function withShareAddress(html, host) {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host ?? '')) return html;
  return html.replace('content="/site/share.jpg"', `content="https://${host}/site/share.jpg"`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = resolve(process.argv[2]);
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  writeFileSync(file, withShareAddress(readFileSync(file, 'utf8'), host));
  console.log(host ? 'Link preview picture address added.' : 'No site address given; the link preview picture keeps a relative address.');
}

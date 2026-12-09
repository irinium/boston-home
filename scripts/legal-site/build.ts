// Builds the public legal pages (B36) into dist/legal-site: npm run build:legal-site.
// Cloudflare Pages serves that folder on boston-home.com (see docs/legal-site.md).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { privacy } from '../../src/features/legal/content/privacy.ts';
import { terms } from '../../src/features/legal/content/terms.ts';
import { buildPages } from '../../src/features/legal/site/render.ts';

const out = join(import.meta.dirname, '../../dist/legal-site');
rmSync(out, { recursive: true, force: true });
for (const page of buildPages({ privacy, terms })) {
  const file = join(out, page.path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, page.html);
}
// Security headers for Cloudflare Pages: no framing, no sniffing, nothing loaded from elsewhere.
writeFileSync(join(out, '_headers'), `/*
  Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
`);
console.log(`legal site written to ${out}`);

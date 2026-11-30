import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import pkg from '../../../package.json';

const FUNCTIONS = join(__dirname, '..');
const SHARED = join(__dirname, 'supabase-client.ts');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

it('pins the Edge Functions to the same supabase-js version as the app', () => {
  const pinned = readFileSync(SHARED, 'utf8').match(/npm:@supabase\/supabase-js@([^'"]+)/)?.[1];
  expect(pinned).toBe(pkg.dependencies['@supabase/supabase-js']);
});

it('imports supabase-js only through the shared client module', () => {
  const direct = sourceFiles(FUNCTIONS)
    .filter((file) => file !== SHARED && /['"](npm:|jsr:|https?:\/\/[^'"]*)@?supabase\/supabase-js/.test(readFileSync(file, 'utf8')))
    .map((file) => relative(FUNCTIONS, file));
  expect(direct).toEqual([]);
});

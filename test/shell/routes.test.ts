import { existsSync } from 'fs';
import { join } from 'path';

import { routes } from '@/shell/routes';

it('lists each route once, in name order', () => {
  const names = routes.map((r) => r.name);
  expect(names).toEqual([...new Set(names)].sort());
});

it('names only screens that exist under src/app', () => {
  for (const { name } of routes) {
    expect(existsSync(join(__dirname, '../../src/app', `${name}.tsx`))).toBe(true);
  }
});

// The database defines the join and booking error codes (meeting_join_errors(), booking_errors());
// this keeps the app's texts in step with the latest definition in the migrations.
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

import { meetings } from '@/i18n/meetings';

const MIGRATIONS = join(__dirname, '../../../supabase/migrations');

/** The codes in the latest migration that defines `public.<name>()`. */
function latestCodes(name: string): string[] {
  const pattern = new RegExp(`function public\\.${name}\\(\\) returns text\\[\\][\\s\\S]*?array\\[([\\s\\S]*?)\\]`, 'g');
  let codes: string[] = [];
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    for (const match of readFileSync(join(MIGRATIONS, file), 'utf8').matchAll(pattern)) {
      codes = [...match[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    }
  }
  return codes;
}

it.each([
  ['meeting_join_errors', 'joinErrors'],
  ['booking_errors', 'errors'],
] as const)('every code of %s has a text in both languages', (fn, group) => {
  const codes = latestCodes(fn);
  expect(codes.length).toBeGreaterThan(3);
  for (const lang of ['uk', 'en'] as const) {
    expect(Object.keys(meetings[lang][group])).toEqual(expect.arrayContaining(codes));
  }
});

it('the meeting-join function adds only video_unavailable to the join codes', () => {
  expect(Object.keys(meetings.en.joinErrors).sort()).toEqual([...latestCodes('meeting_join_errors'), 'video_unavailable'].sort());
});

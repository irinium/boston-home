import { EMPTY_DRAFT } from '@/lib/draft';

import { autosaveStatus } from './autosave';

const VALID = { ...EMPTY_DRAFT, title: 'A calm home', country_code: 'IT', city: 'Roma' };

describe('autosaveStatus', () => {
  it('saves a changed new listing or draft as a draft, and keeps a paused one paused', () => {
    expect(autosaveStatus('none', VALID, EMPTY_DRAFT)).toBe('draft');
    expect(autosaveStatus('draft', { ...VALID, city: 'Milano' }, VALID)).toBe('draft');
    expect(autosaveStatus('paused', { ...VALID, city: 'Milano' }, VALID)).toBe('paused');
  });

  it('never saves an active, hidden or not yet loaded listing', () => {
    expect(autosaveStatus('active', { ...VALID, city: 'Milano' }, VALID)).toBeNull();
    expect(autosaveStatus('hidden', { ...VALID, city: 'Milano' }, VALID)).toBeNull();
    expect(autosaveStatus('unknown', VALID, EMPTY_DRAFT)).toBeNull();
  });

  it('saves nothing untouched, nor a row the database would refuse', () => {
    expect(autosaveStatus('none', EMPTY_DRAFT, EMPTY_DRAFT)).toBeNull();
    expect(autosaveStatus('draft', { ...VALID }, VALID)).toBeNull();
    expect(autosaveStatus('none', { ...EMPTY_DRAFT, title: 'Only a title' }, EMPTY_DRAFT)).toBeNull();
  });
});

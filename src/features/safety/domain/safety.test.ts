import { CHECKLIST_KEYS, counterpart, EMPTY_CHECKLIST, isComplete, needsChecklist, SAFETY_TIP_KEYS } from './safety';

const M = { id: 'm1', starts_at: '2026-12-01T10:00:00Z', owner_id: 'me', requester_id: 'her' };

it('has the tips and checklist items the product asks for', () => {
  expect(SAFETY_TIP_KEYS).toEqual(expect.arrayContaining(['publicPlace', 'noMoney', 'noAddress']));
  expect(CHECKLIST_KEYS).toHaveLength(4);
});

it('is complete only when every item is ticked', () => {
  expect(isComplete(EMPTY_CHECKLIST)).toBe(false);
  expect(isComplete({ ...EMPTY_CHECKLIST, noMoney: true, noAddress: true, publicPlace: true })).toBe(false);
  expect(isComplete({ noMoney: true, noAddress: true, publicPlace: true, toldSomeone: true })).toBe(true);
});

it('finds the other woman of a meeting', () => {
  expect(counterpart(M, 'me')).toBe('her');
  expect(counterpart(M, 'her')).toBe('me');
});

describe('needsChecklist', () => {
  it('asks before a first meeting with her', async () => {
    const hasMetBefore = jest.fn(async () => false);
    await expect(needsChecklist({ hasMetBefore }, M, 'me', new Set())).resolves.toBe(true);
    expect(hasMetBefore).toHaveBeenCalledWith('her', M.starts_at);
  });
  it('skips it when they met before, or she already confirmed this meeting', async () => {
    await expect(needsChecklist({ hasMetBefore: async () => true }, M, 'me', new Set())).resolves.toBe(false);
    const hasMetBefore = jest.fn();
    await expect(needsChecklist({ hasMetBefore }, M, 'me', new Set(['m1']))).resolves.toBe(false);
    expect(hasMetBefore).not.toHaveBeenCalled();
  });
  it('asks when the history cannot be read', async () => {
    await expect(needsChecklist({ hasMetBefore: () => Promise.reject(new Error('x')) }, M, 'me', new Set())).resolves.toBe(true);
  });
});

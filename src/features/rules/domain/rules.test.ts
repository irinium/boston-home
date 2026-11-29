import { canSubmit, COMMUNITY_RULES_VERSION, ensureRulesAccepted, RULE_KEYS, rulesNeed } from './rules';

const status = (accepted: boolean, current_version = COMMUNITY_RULES_VERSION) => ({
  current_version,
  accepted,
  accepted_at: accepted ? '2026-11-28T00:00:00Z' : null,
});

it('lists the five community rules', () => {
  expect(RULE_KEYS).toEqual(['womenOnly', 'adultsOnly', 'noCommerce', 'noInsults', 'noChildFaces']);
});

describe('rulesNeed', () => {
  it('needs nothing once the current rules are accepted', () => {
    expect(rulesNeed(status(true))).toBe('none');
  });
  it('asks to accept when the app shows the current version', () => {
    expect(rulesNeed(status(false))).toBe('accept');
  });
  it('asks to update the app when the server has newer rules', () => {
    expect(rulesNeed(status(false, COMMUNITY_RULES_VERSION + 1))).toBe('update_app');
  });
});

describe('ensureRulesAccepted', () => {
  it('lets the action go ahead when accepted', async () => {
    const ask = jest.fn();
    await expect(ensureRulesAccepted({ status: async () => status(true), ask })).resolves.toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });
  it('stops the action and asks when not accepted', async () => {
    const ask = jest.fn();
    await expect(ensureRulesAccepted({ status: async () => status(false), ask })).resolves.toBe(false);
    expect(ask).toHaveBeenCalledWith('accept');
  });
  it('lets the database decide when the status cannot be read', async () => {
    const ask = jest.fn();
    await expect(ensureRulesAccepted({ status: () => Promise.reject(new Error('offline')), ask })).resolves.toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });
});

it('needs both confirmations', () => {
  expect(canSubmit(true, true)).toBe(true);
  expect(canSubmit(true, false)).toBe(false);
  expect(canSubmit(false, true)).toBe(false);
});

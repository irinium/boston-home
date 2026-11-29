import { fromRow, isRestricted, OPEN_TO_ALL, sameSettings, toRow } from './settings';

const row = { requests_verified_only: true, requests_max_km: 50, requests_met_only: false };

it('maps database columns to the form and back', () => {
  expect(fromRow(row)).toEqual({ verifiedOnly: true, maxKm: 50, metOnly: false });
  expect(toRow(fromRow(row))).toEqual(row);
});

it('knows when a listing is restricted', () => {
  expect(isRestricted(OPEN_TO_ALL)).toBe(false);
  expect(isRestricted({ ...OPEN_TO_ALL, verifiedOnly: true })).toBe(true);
  expect(isRestricted({ ...OPEN_TO_ALL, maxKm: 25 })).toBe(true);
  expect(isRestricted({ ...OPEN_TO_ALL, metOnly: true })).toBe(true);
});

it('compares settings by value', () => {
  expect(sameSettings(OPEN_TO_ALL, { ...OPEN_TO_ALL })).toBe(true);
  expect(sameSettings(OPEN_TO_ALL, { ...OPEN_TO_ALL, maxKm: 100 })).toBe(false);
});

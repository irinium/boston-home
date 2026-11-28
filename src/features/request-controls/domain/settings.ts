/**
 * Who may send the owner requests. The database enforces it (`request_policy_allows`) and also
 * hides the listing from members who do not qualify; this module only models the form.
 */
export type RequestSettings = {
  verifiedOnly: boolean;
  /** Only members whose own listing point is within this distance; null for anywhere. */
  maxKm: number | null;
  metOnly: boolean;
};

export type RequestSettingsRow = {
  requests_verified_only: boolean;
  requests_max_km: number | null;
  requests_met_only: boolean;
};

/** Distance choices in km. The database refuses anything under 10 km. */
export const DISTANCE_OPTIONS = [25, 50, 100, 250, 500] as const;

export const OPEN_TO_ALL: RequestSettings = { verifiedOnly: false, maxKm: null, metOnly: false };

export const fromRow = (row: RequestSettingsRow): RequestSettings => ({
  verifiedOnly: row.requests_verified_only,
  maxKm: row.requests_max_km,
  metOnly: row.requests_met_only,
});

export const toRow = (s: RequestSettings): RequestSettingsRow => ({
  requests_verified_only: s.verifiedOnly,
  requests_max_km: s.maxKm,
  requests_met_only: s.metOnly,
});

export const isRestricted = (s: RequestSettings) => s.verifiedOnly || s.maxKm !== null || s.metOnly;

export const sameSettings = (a: RequestSettings, b: RequestSettings) =>
  a.verifiedOnly === b.verifiedOnly && a.maxKm === b.maxKm && a.metOnly === b.metOnly;

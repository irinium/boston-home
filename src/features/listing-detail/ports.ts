/** What the listing screen needs beyond the search row: the photo paths. */
export type ListingDetail = { photoPaths: string[] };

/** Resolves to null when the listing is not open to the member. */
export type ListingDetailSource = (listingId: string) => Promise<ListingDetail | null>;

/** Report and block by listing id: always available, the owner's id stays on the server. */
export type ListingActions = {
  block(listingId: string): Promise<void>;
  report(listingId: string, reason: string, details: string): Promise<void>;
};

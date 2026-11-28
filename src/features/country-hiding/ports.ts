/** The owner's hidden countries, plus her listing's own country for the "add my country" hint. */
export type HiddenCountries = { codes: string[]; ownCountry: string };

/** `load` gives null when she has no listing yet. */
export type HiddenCountriesStore = {
  load(ownerId: string): Promise<HiddenCountries | null>;
  save(ownerId: string, codes: string[]): Promise<void>;
};

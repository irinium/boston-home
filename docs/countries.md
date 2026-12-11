# Countries

Members choose a country by name, not by its ISO code (B54). `CountryField` (`src/features/countries`) is a text field with suggestions: she types part of a name in English or Ukrainian, or the two-letter code, and picks a country from the list below the field. The field shows the chosen country by name in the app language; clearing the text clears the choice.

It is used for the country filter, the listing's own country and the country to live together, and the "Hide in countries" list.

The names come from `src/features/countries/names.ts`, generated once from the Unicode CLDR region names through Node's `Intl.DisplayNames`, so the app does not depend on `Intl` support in Hermes. It holds the ISO 3166-1 alpha-2 countries and territories plus Kosovo (XK), without withdrawn and grouping codes (EU, UN, SU and others). The database still stores and checks two-letter codes, so nothing changes on the server.

Listing cards and the listing screen still show the code next to the city; they move to names with the card redesign (T72).

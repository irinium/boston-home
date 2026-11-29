# Map of listings

- **Points only.** `map_listings` returns approximate points (listing id and the ~5 km obfuscated coordinates, no text, no photos) inside the visible box. The box is widened to at least 10 km on each side, and one call returns at most 200 points. It is for trusted members only.
- **Cards.** `map_listing_cards` returns the cards behind up to 20 points, for a tapped point and for groups that cannot be split by zooming.
- **One visibility rule.** `visible_listings` is the single place that decides which listings a viewer may see and how the search filters apply. `search_listings` and both map functions read from it, so a new safety rule reaches the map and search together.
- **Daily budget.** Each member has a rolling 24-hour budget of distinct listings: 2000 points and 100 cards by default (`app_settings.map_daily_points` and `map_daily_cards`). Points and cards already seen are free again. Over budget, the call fails with `rate_limited` and the app says that new places will be available later. This stops anyone from tiling the map to copy the whole base.
- **App.** The map screen clusters points on a grid, zooms into a group when it is tapped, and shows a list for groups that cannot be split. It uses the current search filters. Guests, members who are not trusted yet, and members whose account fails to load each get their own prompt.
- **Platforms.** Without a maps API key for a platform, the Map link is hidden on that platform.
- **Provider.** Google Maps on iOS and Android (`PROVIDER_GOOGLE`, decision D11). Each platform needs its own restricted API key in the EAS environment (`GOOGLE_MAPS_IOS_API_KEY`, `GOOGLE_MAPS_ANDROID_API_KEY`) and a Google Cloud billing account. Setup steps are in [google-maps.md](google-maps.md).

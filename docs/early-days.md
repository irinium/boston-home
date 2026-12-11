# Early days: the empty list

While the app is new the list is often empty. Instead of a bare "no listings" line it shows an honest invitation (B60, `src/features/early-days`):

- with no filters on: "You are among the first", a short note that the app has just started, and "Create a listing" (to sign-in for guests, to the editor for members without a listing; hidden once she has one);
- with filters on: "Nobody matches these filters yet" (try wider filters or look again later) and "Clear filters".

The app never shows example or made-up listings: in a safety app a person who does not exist would break trust.

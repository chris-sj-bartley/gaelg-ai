# ADR 0002: The Manx interface shows only human-verified translations

## Status

Accepted — 2026-12-20

## Context

The site has an English/Gaelg language switch and an i18n table with an `en` and a `gv` locale. The `gv` locale is intentionally empty, so choosing Gaelg currently changes nothing visible. An architecture review flagged this as a shallow module (an interface with no behaviour behind it) and suggested removing the switch or filling the locale.

Machine-generated Manx is not reliable enough to put in front of Manx speakers, and an interface in poor Manx would undercut a site whose purpose is to support the language.

## Decision

- Keep the language switch and the i18n plumbing in place.
- Add a string to the `gv` locale only after a human Manx speaker has verified it. Any key missing from `gv` falls back to English.
- Never fill `gv` from machine translation, including this site's own MT model.

## Consequences

- Until verified translations exist, choosing Gaelg looks the same as English. This is expected and not a bug.
- Architecture reviews should not suggest removing the switch or auto-filling `gv`.
- Unused keys may still be pruned from `en`; that does not touch this decision.

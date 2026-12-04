# Backlog

Plans and ideas that are not decided rules yet (those live in CLAUDE.md). Remove an item once it is done or dropped.

## Next

- **Store release with sync**: the sync server and data model 2 are done and in use (laptop extension + phone PWA,
  see README: Sync server; decisions in CLAUDE.md). Left: a Chrome Web Store release (`npm run release`, version
  above the published 2.1.0; 2.2.0 was never published), when the user decides.

- **Mobile (web version on Android)**: the bottom navigation, the phone tracker (3 tiles a row, time sheet) and the
  board (one column, tabs) are done. Left, seen at 390px: the actions editor table scrolls sideways, the notepad's
  status bar is cut off at the right, double-tap (new note, rename) may be unreliable on touch.

## Goals, Routine, Calendar (built 2026-12-04, decisions in CLAUDE.md)

- **Notifications**: they come only while an NTab page is open (the user tries whether that is enough); reliable
  ones in the extension would need the `notifications` (+ `alarms`) permission, a store change to confirm first.
- Ideas mentioned with the design, not built: a tracker type linked to a goal directly (now a goal's tracker rule
  does it), the share of the routine kept per week, "now" on the home screen.

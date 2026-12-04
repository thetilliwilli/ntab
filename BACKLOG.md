# Backlog

Plans and ideas that are not decided rules yet (those live in CLAUDE.md). Remove an item once it is done or dropped.

## Next

- **Store release with sync**: the sync server and data model 2 are done and in use (laptop extension + phone PWA,
  see README: Sync server; decisions in CLAUDE.md). Left: a Chrome Web Store release (`npm run release`, version
  above the published 2.1.0; 2.2.0 was never published), when the user decides.

- **Mobile (web version on Android)**: the bottom navigation, the phone tracker (3 tiles a row, time sheet) and the
  board (one column, tabs) are done. Left, seen at 390px: the actions editor table scrolls sideways, the notepad's
  status bar is cut off at the right, double-tap (new note, rename) may be unreliable on touch.

## Goals, Routine, Calendar (agreed with the user 2026-12-04; build in this order)

Links between apps are fields in the records themselves (no link store); every link shown is a jump to the other
record (a task's goal chip opens the goal, a goal lists its tasks).

1. **Goals**: done (decisions in CLAUDE.md).
2. **Links**: a task has `goalId` (chosen in the task dialog, a chip on the card, a filter on the board); a goal
   shows its tasks and "+ Task".
3. **Routine**: one week template, 7 columns × 24 h of blocks (name, icon, start, length, color; optional tracker
   type and goal); different blocks per day; "copy day to…", blocks made for several days at once, drag to move and
   resize (5 min steps). "Now: 🍳 Breakfast until 08:30, next 🏃 Exercise"; with a tracker type, whether the block
   was kept. Notifications at the start of a block, only while an NTab page is open (the user tries whether it is
   useful; outside of that would need `alarms` + `notifications` permissions).
4. **Calendar**: its events are tasks with a time (`startAt`, `endAt`), no all-day items, no repeats (the routine is
   for that), no other kinds of events. Week (desktop), day (phone), month; click or drag on an empty place makes a
   task (it also appears in Task, status planned), drag to move and resize, a click opens the task dialog; a side
   list of tasks without a time to drag in; overlays: the routine (the plan) and tracker activities (what happened).
   Done tasks stay, crossed out. Notifications at a task's start, while a page is open.

Navigation for 8 screens: done (Settings → Navigation, icons only on phones).

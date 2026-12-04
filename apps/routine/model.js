/* the routine over the store "routine" (see shared/db.js): one week template of blocks, each on one weekday
   (0 = Monday) from startMin for lengthMin minutes. "now" and "next" come from the clock; whether a block of this
   week was kept comes from the tracker (when the block has a tracker type). read again whenever the store changes */

import * as db from "../../shared/db.js";
import * as tracker from "../tracker/model.js";
import * as goals from "../goals/model.js";

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const COLORS = ["blue", "green", "orange", "red", "purple", "teal", "gray"];
export const STEP = 5; // minutes: times snap to it
export const DAY_MIN = 1440;

const subs = new Set();
let blocks = []; // by day, then start
let started = false;

export const getBlocks = () => blocks;
export const blockById = (id) => blocks.find((b) => b.id === id);
export const blocksOf = (day) => blocks.filter((b) => b.day === day);
export const subscribe = (fn) => subs.add(fn);
const emit = () => subs.forEach((fn) => fn());

async function reload() {
  blocks = (await db.all("routine")).sort((a, b) => a.day - b.day || a.startMin - b.startMin || a.lengthMin - b.lengthMin);
  emit();
}

export async function start() {
  if (!started) {
    await Promise.all([reload(), tracker.start(), goals.load()]);
    tracker.subscribe(emit);
    goals.subscribe(emit);
  }
  started = true;
}

db.onChange(({ store }) => started && store === "routine" && reload().catch(console.error));

/* ---------- time ---------- */

export const weekday = (t) => (new Date(t).getDay() + 6) % 7;
export const minuteOfDay = (t) => {
  const d = new Date(t);
  return d.getHours() * 60 + d.getMinutes();
};
export const snap = (m) => Math.max(0, Math.min(DAY_MIN, Math.round(m / STEP) * STEP));
const pad = (n) => String(n).padStart(2, "0");
export const hm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; // 1440 -> "24:00"
/* "7:20", "0720", "720", "7.20", "24:00" -> minutes of the day, NaN if it isn't one */
export function parseHm(s) {
  const t = /^(\d{1,2})[:.]?(\d{2})$/.exec(String(s).trim());
  if (!t) return NaN;
  const [h, m] = [Number(t[1]), Number(t[2])];
  return m < 60 && (h < 24 || (h === 24 && m === 0)) ? h * 60 + m : NaN;
}
/* the start of this week's Monday */
export function weekStart(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - weekday(t));
  return d.getTime();
}
/* the time a block starts on this week's date of its weekday */
export function blockTime(b, week = weekStart()) {
  const d = new Date(week);
  d.setDate(d.getDate() + b.day);
  return d.getTime() + b.startMin * 60000;
}

/* the block running now (the latest started, if they overlap) and the next one to start (today, or on a later day) */
export function nowNext(t = Date.now()) {
  const day = weekday(t);
  const m = minuteOfDay(t);
  const today = blocksOf(day);
  const current = today.filter((b) => b.startMin <= m && m < b.startMin + b.lengthMin).at(-1) ?? null;
  let next = today.find((b) => b.startMin > m) ?? null;
  let nextDay = day;
  for (let i = 1; !next && i <= 7; i++) {
    nextDay = (day + i) % 7;
    next = blocksOf(nextDay)[0] ?? null;
  }
  return { current, next, nextDay };
}

/* whether a block of this week was kept, from the tracker: null (no tracker type, or it hasn't started yet),
   else { state: "kept" | "missed" | "open", text }. an activity: kept once half of the block was spent on it;
   an event: kept when one was logged within the block */
export function kept(b, now = Date.now()) {
  const type = b.trackerTypeId && tracker.typeById(b.trackerTypeId);
  if (!type) return null;
  const from = blockTime(b);
  const to = from + b.lengthMin * 60000;
  if (from > now) return null;
  const open = now < to;
  if (type.kind === "activity") {
    let ms = 0;
    for (const e of tracker.getEntries()) {
      if (e.typeId !== type.id || e.endAt === undefined) continue;
      const a = Math.max(e.at, from);
      const z = Math.min(e.endAt ?? now, to, now);
      if (z > a) ms += z - a;
    }
    const min = Math.floor(ms / 60000);
    const ok = min * 2 >= b.lengthMin;
    return { state: ok ? "kept" : open ? "open" : "missed", text: `${type.icon} ${min} / ${b.lengthMin} min` };
  }
  const n = tracker.getEntries().filter((e) => e.typeId === type.id && e.at >= from && e.at < to).length;
  return { state: n ? "kept" : open ? "open" : "missed", text: `${type.icon} ×${n}` };
}

/* ---------- changes ---------- */

const clean = (b) => {
  const startMin = snap(b.startMin);
  const lengthMin = Math.max(STEP, Math.min(DAY_MIN - startMin, snap(b.lengthMin)));
  return { ...b, startMin, lengthMin };
};

/* one new block per day of `days`: { name, icon, startMin, lengthMin, color, trackerTypeId, goalId } */
export function add(fields, days) {
  const now = Date.now();
  return db.put("routine", days.map((day) => clean({ ...fields, id: db.uuid(), day, createdAt: now })));
}

export const update = (id, patch) => db.update("routine", id, (b) => b && clean({ ...b, ...patch }));

export const remove = (id) => db.remove("routine", id);

/* the blocks of day `from` go to the days `to` too, replacing theirs */
export function copyDay(from, to) {
  const now = Date.now();
  const src = blocksOf(from);
  const keep = blocks.filter((b) => !to.includes(b.day));
  const copies = to.filter((d) => d !== from).flatMap((day) => src.map((b) => ({ ...b, id: db.uuid(), day, createdAt: now })));
  return db.replace("routine", [...keep, ...copies]);
}

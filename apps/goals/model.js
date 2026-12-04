/* goals over the store "goals" (see shared/db.js): a tree of any depth (parentId, rank among the siblings); every
   node is a goal, the user decides what it stands for (an area, a goal, a stage). how far a goal is comes from its
   measure (kind + options), worked out here from the goal, its subgoals, the tasks linked to it (board) and the
   tracker entries. the state is read again whenever a store it uses changes, here or on another page */

import * as db from "../../shared/db.js";
import { rerank, nextRank } from "../../shared/model.js";
import * as board from "../board/model.js";
import * as tracker from "../tracker/model.js";

export const KINDS = { check: "Done or not", number: "A number", tasks: "Its tasks", tracker: "A tracker rule", children: "Its subgoals" };

const subs = new Set();
let goals = []; // by rank
let started = false;

export const getGoals = () => goals;
export const goalById = (id) => goals.find((g) => g.id === id);
export const childrenOf = (parentId) => goals.filter((g) => (g.parentId ?? null) === parentId);
export const tasksOf = (id) => board.getTasks().filter((t) => t.goalId === id);
export const subscribe = (fn) => subs.add(fn);
const emit = () => subs.forEach((fn) => fn());

async function reload() {
  goals = (await db.all("goals")).sort((a, b) => a.rank - b.rank);
  // a goal whose parent is gone (deleted on another device) shows at the top level
  const ids = new Set(goals.map((g) => g.id));
  for (const g of goals) if (g.parentId != null && !ids.has(g.parentId)) g.parentId = null;
  emit();
}

/* the goals only (the board shows them on its cards) */
export async function load() {
  if (started) return;
  await reload();
  started = true;
}

/* the goals with what their measures need: the tasks and the tracker */
export async function start() {
  await Promise.all([load(), board.start(), tracker.start()]);
  board.subscribe(emit);
  tracker.subscribe(emit);
}

db.onChange(({ store }) => started && store === "goals" && reload().catch(console.error));

/* the goal's parents, the top one first */
export function pathOf(id) {
  const out = [];
  for (let g = goalById(goalById(id)?.parentId); g; g = goalById(g.parentId)) out.unshift(g);
  return out;
}

/* the goal and everything under it */
export function subtree(id) {
  const out = [];
  const walk = (pid) => childrenOf(pid).forEach((g) => (out.push(g), walk(g.id)));
  const g = goalById(id);
  if (g) out.push(g), walk(id);
  return out;
}

/* the tree in display order: [{ goal, depth }] */
export function flat(pid = null, depth = 0, out = []) {
  for (const g of childrenOf(pid)) {
    out.push({ goal: g, depth });
    flat(g.id, depth + 1, out);
  }
  return out;
}

/* ---------- changes ---------- */

export function add({ name, description = "", parentId = null, kind = "check", options = {} }) {
  const now = Date.now();
  const g = { id: db.uuid(), name, description, parentId, rank: nextRank(childrenOf(parentId)), kind, options, doneAt: null, createdAt: now, updatedAt: now };
  return db.put("goals", g);
}

/* a new parent puts the goal last among its new siblings */
export function update(id, patch) {
  const g = goalById(id);
  if (g && "parentId" in patch && (patch.parentId ?? null) !== (g.parentId ?? null)) {
    if (patch.parentId && subtree(id).some((x) => x.id === patch.parentId)) return Promise.reject(new Error("a goal can't go under itself"));
    patch = { ...patch, rank: nextRank(childrenOf(patch.parentId ?? null)) };
  }
  return db.update("goals", id, (r) => r && { ...r, ...patch });
}

/* deletes the goal with its subgoals; returns them (for undo) */
export async function remove(id) {
  const gone = subtree(id);
  await db.remove("goals", gone.map((g) => g.id));
  return gone;
}

export const restore = (list) => db.put("goals", list);

/* moves the goal one place up (-1) or down (+1) among its siblings: one record written */
export function shift(id, dir) {
  const sib = childrenOf(goalById(id)?.parentId ?? null);
  const at = sib.findIndex((g) => g.id === id);
  const to = at + dir;
  if (at === -1 || to < 0 || to >= sib.length) return Promise.resolve();
  const list = sib.filter((g) => g.id !== id);
  list.splice(to, 0, { ...sib[at], rank: null });
  const moved = rerank(list).filter((g) => g.id === id || goalById(g.id).rank !== g.rank);
  return db.put("goals", moved);
}

/* ---------- how far a goal is ---------- */

const DAY = 864e5;
const startOfDay = (t) => new Date(t).setHours(0, 0, 0, 0);
/* weeks start on Monday */
const startOfWeek = (t) => {
  const d = new Date(startOfDay(t));
  return d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
};
const nextPeriod = (from, period) => {
  const d = new Date(from);
  d.setDate(d.getDate() + (period === "week" ? 7 : 1));
  return d.getTime();
};
export const periodStart = (t, period) => (period === "week" ? startOfWeek(t) : startOfDay(t));

/* the tracker value of a type in [from, to): how many entries started in it, or the minutes of activity in it */
export function trackerValue(typeId, measure, from, to, now = Date.now()) {
  let n = 0;
  for (const e of tracker.getEntries()) {
    if (e.typeId !== typeId) continue;
    if (measure === "minutes") {
      if (e.endAt === undefined) continue;
      const a = Math.max(e.at, from);
      const b = Math.min(e.endAt ?? now, to);
      if (b > a) n += (b - a) / 60000;
    } else if (e.at >= from && e.at < to) n++;
  }
  return measure === "minutes" ? Math.floor(n) : n;
}

/* the rule of a "tracker" goal over its periods, the oldest first, the current one last:
   [{ from, value, state: "met" | "missed" | "open" }] ("open": the current period, not decided yet) */
export function trackerPeriods(o, count, now = Date.now()) {
  const type = tracker.typeById(o.typeId);
  if (!type) return [];
  const cur = periodStart(now, o.period);
  const since = periodStart(type.createdAt ?? 0, o.period);
  let from = cur;
  for (let i = 1; i < count && from > since; i++) from = periodStart(from - DAY, o.period);
  const out = [];
  for (; from <= cur; from = nextPeriod(from, o.period)) {
    const value = trackerValue(o.typeId, o.measure, from, nextPeriod(from, o.period), now);
    const ok = o.op === "max" ? value <= o.value : value >= o.value;
    // the current period: "at most" holds so far (it can still fail), "at least" is not reached yet
    out.push({ from, value, state: from === cur ? (ok && o.op === "min" ? "met" : "open") : ok ? "met" : "missed" });
  }
  return out;
}

const STRIP = { day: 14, week: 8 };
export const stripLength = (period) => STRIP[period] ?? 14;

/* { value: 0..1, text } of a goal; a goal marked done is 1 */
export function progress(g, seen = new Set()) {
  if (seen.has(g.id)) return { value: 0, text: "" };
  seen.add(g.id);
  const o = g.options ?? {};
  const done = g.doneAt != null;
  const clamp = (x) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);
  let r;
  switch (g.kind) {
    case "number": {
      const start = Number(o.start) || 0;
      const span = Number(o.target) - start;
      const cur = Number(o.current) || 0;
      r = { value: span ? clamp((cur - start) / span) : cur === Number(o.target) ? 1 : 0, text: `${fmtNum(cur)} / ${fmtNum(Number(o.target) || 0)}${o.unit ? ` ${o.unit}` : ""}` };
      break;
    }
    case "tasks": {
      const tasks = tasksOf(g.id);
      const n = tasks.filter((t) => t.status === "done").length;
      r = { value: tasks.length ? n / tasks.length : 0, text: tasks.length ? `${n} / ${tasks.length} tasks done` : "no tasks yet" };
      break;
    }
    case "tracker": {
      const list = trackerPeriods(o, stripLength(o.period));
      const closed = list.filter((p) => p.state !== "open");
      const met = closed.filter((p) => p.state === "met").length;
      const cur = list.at(-1);
      const word = o.period === "week" ? "this week" : "today";
      r = {
        value: closed.length ? met / closed.length : cur?.state === "met" ? 1 : 0,
        text: !tracker.typeById(o.typeId) ? "no tracker type" : `${word} ${fmtValue(cur?.value ?? 0, o.measure)} · ${closed.length ? `${met} of ${closed.length} ${o.period === "week" ? "weeks" : "days"} met` : "no full period yet"}`,
      };
      break;
    }
    case "children": {
      const kids = childrenOf(g.id);
      r = { value: kids.length ? kids.reduce((s, k) => s + progress(k, seen).value, 0) / kids.length : 0, text: kids.length ? `${kids.filter((k) => k.doneAt != null).length} / ${kids.length} subgoals done` : "no subgoals yet" };
      break;
    }
    default:
      r = { value: 0, text: "" };
  }
  return done ? { value: 1, text: r.text ? `done · ${r.text}` : "done" } : r;
}

export const fmtNum = (n) => (Number.isFinite(n) ? n.toLocaleString("en-US").replace(/,/g, " ") : "?");
export const fmtValue = (v, measure) => (measure === "minutes" ? (v >= 60 ? `${Math.floor(v / 60)}h ${String(v % 60).padStart(2, "0")}m` : `${v}m`) : `×${v}`);

/* "🚬 Smoked: at most ×0 a day" */
export function ruleText(o) {
  const type = tracker.typeById(o.typeId);
  if (!type) return "no tracker type chosen";
  return `${type.icon} ${type.name}: ${o.op === "max" ? "at most" : "at least"} ${fmtValue(Number(o.value) || 0, o.measure)} a ${o.period === "week" ? "week" : "day"}`;
}

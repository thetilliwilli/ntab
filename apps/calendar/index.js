/* the Calendar app: the tasks of the board that have a time (startAt, endAt), by day, week or month. the mouse draws
   a new task on an empty place, drags a task to another time or day, drags its bottom edge; a click opens the task's
   dialog (the board's, over the calendar). the side list holds the tasks without a time: drag one in. overlays: the
   routine (the plan) behind, the tracker's activities (what happened) on the right edge */

import * as board from "../board/model.js";
import * as routine from "../routine/model.js";
import * as tracker from "../tracker/model.js";
import * as goals from "../goals/model.js";
import { notifyOn, setNotify } from "../routine/notify.js";
import { $, el, isTouch } from "../../shared/util.js";
import { openIn } from "../../shared/link.js";
import { DAY, ymd, hm, startOfDay, addDays, startOfWeek } from "../../shared/time.js";

const PX = 1; // pixels per minute
const STEP = 5; // minutes
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

let view = isTouch() ? "day" : "week"; // "day" | "week" | "month"
let anchor = startOfDay(Date.now()); // a day of the period shown
let showPlan = true; // the routine behind
let showFact = true; // the tracker's activities on the right edge
let scrolled = false;
let drag = null;
let suppressClick = false;

const report = (e) => alert(e?.message || String(e));
const snapMin = (m) => Math.max(0, Math.min(1440, Math.round(m / STEP) * STEP));
const endOf = (t) => t.endAt ?? t.startAt + 36e5;
const timed = () => board.getTasks().filter((t) => t.startAt != null);
const inRange = (from, to) => timed().filter((t) => t.startAt < to && endOf(t) > from);
const openTask = (arg) => openIn("board", arg, { stay: true });

/* the days of the period: [start of each day] */
function days() {
  if (view === "day") return [anchor];
  if (view === "week") return Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchor), i));
  const first = new Date(anchor);
  first.setDate(1);
  const from = startOfWeek(first.getTime());
  return Array.from({ length: 42 }, (_, i) => addDays(from, i));
}

function title() {
  const d = new Date(anchor);
  if (view === "month") return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  if (view === "day") return `${WD[(d.getDay() + 6) % 7]} ${ymd(anchor)}`;
  const ds = days();
  return `${ymd(ds[0])} – ${ymd(ds[6]).slice(5)}`;
}

function step(dir) {
  if (view === "day") anchor = addDays(anchor, dir);
  else if (view === "week") anchor = addDays(anchor, 7 * dir);
  else {
    const d = new Date(anchor);
    d.setDate(1);
    d.setMonth(d.getMonth() + dir);
    anchor = d.getTime();
  }
  render();
}

/* ---------- render ---------- */

function render() {
  $("cl-title").textContent = title();
  for (const b of $("cl-views").querySelectorAll("button")) b.classList.toggle("on", b.dataset.view === view);
  $("cl-notify").classList.toggle("on", notifyOn("calendar"));
  $("cl-notify").textContent = notifyOn("calendar") ? "🔔 Notify: on" : "🔕 Notify: off";
  $("app-calendar").dataset.view = view;
  renderSide();
  if (view === "month") renderMonth();
  else renderTimeGrid();
}

/* the tasks without a time (not done): drag one into the calendar, or click it */
function renderSide() {
  const box = $("cl-side");
  box.textContent = "";
  const list = board.getTasks().filter((t) => t.startAt == null && t.status !== "done");
  box.append(el("h3", "", `No time · ${list.length}`));
  for (const t of list) {
    const n = el("div", `cl-side-task s-${t.status}`);
    n.dataset.id = t.id;
    n.tabIndex = 0;
    n.title = "Drag into the calendar, or click to open";
    n.append(el("span", "cl-side-name", t.name), el("span", "cl-side-status", board.STATUS_NAMES[t.status] ?? t.status));
    n.addEventListener("keydown", (e) => e.key === "Enter" && openTask({ taskId: t.id }));
    box.append(n);
  }
  if (!list.length) box.append(el("div", "muted", "Every open task has a time."));
}

/* lanes for overlapping items [{ from, to }] of one day: adds lane, lanes */
function lanes(items) {
  items.sort((a, b) => a.from - b.from || b.to - a.to);
  let group = [];
  let end = -1;
  const flush = () => {
    const n = Math.max(1, ...group.map((g) => g.lane + 1));
    group.forEach((g) => (g.lanes = n));
    group = [];
  };
  for (const it of items) {
    if (it.from >= end) flush();
    const ends = [];
    for (const g of group) ends[g.lane] = Math.max(ends[g.lane] ?? 0, g.to);
    it.lane = ends.findIndex((e) => e <= it.from);
    if (it.lane === -1) it.lane = ends.length;
    group.push(it);
    end = Math.max(end, it.to);
  }
  flush();
  return items;
}

function renderTimeGrid() {
  const box = $("cl-grid");
  const keep = box.querySelector(".cl-week")?.scrollTop;
  box.textContent = "";
  const ds = days();
  const now = Date.now();
  const today = startOfDay(now);
  const wrap = el("div", "cl-week");
  const head = el("div", "cl-head");
  head.style.gridTemplateColumns = `52px repeat(${ds.length}, minmax(0, 1fr))`;
  head.append(el("div", "cl-corner"));
  const body = el("div", "cl-body");
  const hours = el("div", "cl-hours");
  for (let h = 0; h < 24; h++) {
    const s = el("span", "", `${String(h).padStart(2, "0")}:00`);
    s.style.top = `${h * 60 * PX}px`;
    hours.append(s);
  }
  const cols = el("div", "cl-cols");
  cols.style.gridTemplateColumns = `repeat(${ds.length}, minmax(0, 1fr))`;
  for (const d of ds) {
    const wd = (new Date(d).getDay() + 6) % 7;
    const h = el("button", `cl-day-head${d === today ? " today" : ""}`);
    h.type = "button";
    h.title = "Open this day";
    h.append(el("span", "cl-day-name", WD[wd]), el("span", "cl-day-date", ymd(d).slice(5)));
    h.addEventListener("click", () => {
      view = "day";
      anchor = d;
      render();
    });
    head.append(h);

    const col = el("div", `cl-col${d === today ? " today" : ""}`);
    col.dataset.day = d;
    const dayEnd = addDays(d, 1);
    const mins = (t) => (Math.min(Math.max(t, d), dayEnd) - d) / 60000;
    if (showPlan)
      for (const b of routine.blocksOf(wd)) {
        const p = el("div", `cl-plan c-${b.color ?? "blue"}`, `${b.icon ? `${b.icon} ` : ""}${b.name}`);
        Object.assign(p.style, { top: `${b.startMin * PX}px`, height: `${b.lengthMin * PX}px` });
        col.append(p);
      }
    if (showFact)
      for (const e of tracker.getEntries()) {
        const type = tracker.typeById(e.typeId);
        const end = e.endAt === undefined ? e.at : (e.endAt ?? now);
        if (e.at >= dayEnd || end < d || (e.endAt === undefined && e.at < d)) continue;
        const f = el("div", e.endAt === undefined ? "cl-fact ev" : "cl-fact");
        f.style.top = `${mins(e.at) * PX}px`;
        if (e.endAt !== undefined) f.style.height = `${Math.max(2, (mins(end) - mins(e.at)) * PX)}px`;
        f.title = `${type?.icon ?? "•"} ${type?.name ?? "?"} ${hm(e.at)}${e.endAt !== undefined ? `–${e.endAt === null ? "now" : hm(e.endAt)}` : ""}`;
        col.append(f);
      }
    const items = lanes(inRange(d, dayEnd).map((t) => ({ t, from: mins(t.startAt), to: Math.max(mins(t.startAt) + STEP, mins(endOf(t))) })));
    for (const it of items) col.append(taskNode(it));
    if (d === today) {
      const line = el("div", "cl-nowline");
      line.style.top = `${((now - d) / 60000) * PX}px`;
      col.append(line);
    }
    cols.append(col);
  }
  body.append(hours, cols);
  wrap.append(head, body);
  box.append(wrap);
  if (keep != null) wrap.scrollTop = keep;
  else if (!scrolled && !$("app-calendar").hidden) {
    scrolled = true;
    wrap.scrollTop = 7 * 60 * PX - 20;
  }
}

function taskNode({ t, from, to, lane, lanes: n }) {
  const goal = goals.goalById(t.goalId);
  const node = el("div", `cl-task s-${t.status}`);
  node.dataset.id = t.id;
  node.tabIndex = 0;
  Object.assign(node.style, { top: `${from * PX}px`, height: `${(to - from) * PX}px`, left: `${(lane / n) * 100}%`, width: `calc(${100 / n}% - 8px)` });
  if (to - from < 30) node.classList.add("short");
  const time = `${hm(t.startAt)}–${hm(endOf(t))}`;
  node.title = [t.name, `${ymd(t.startAt)} ${time}`, board.STATUS_NAMES[t.status], goal && `goal: ${goal.name}`].filter(Boolean).join("\n");
  node.append(el("div", "cl-task-name", t.name), el("div", "cl-task-time", time), el("div", "cl-resize"));
  node.addEventListener("keydown", (e) => e.key === "Enter" && openTask({ taskId: t.id }));
  return node;
}

function renderMonth() {
  const box = $("cl-grid");
  box.textContent = "";
  const ds = days();
  const month = new Date(anchor).getMonth();
  const today = startOfDay(Date.now());
  const grid = el("div", "cl-month");
  for (const w of WD) grid.append(el("div", "cl-month-wd", w));
  for (const d of ds) {
    const cell = el("div", `cl-cell${new Date(d).getMonth() !== month ? " other" : ""}${d === today ? " today" : ""}`);
    cell.dataset.day = d;
    const num = el("button", "cl-cell-num", String(new Date(d).getDate()));
    num.type = "button";
    num.title = "Open this day";
    num.addEventListener("click", () => {
      view = "day";
      anchor = d;
      render();
    });
    cell.append(num);
    const list = inRange(d, addDays(d, 1)).sort((a, b) => a.startAt - b.startAt);
    for (const t of list.slice(0, 4)) {
      const n = el("div", `cl-cell-task s-${t.status}`, `${t.startAt >= d ? hm(t.startAt) : "…"} ${t.name}`);
      n.dataset.id = t.id;
      n.title = `${t.name}\n${ymd(t.startAt)} ${hm(t.startAt)}–${hm(endOf(t))}`;
      cell.append(n);
    }
    if (list.length > 4) cell.append(el("div", "cl-cell-more", `+${list.length - 4} more`));
    grid.append(cell);
  }
  box.append(grid);
}

/* ---------- mouse: draw, move, resize, drop from the side list ---------- */

const minuteAt = (col, y) => (y - col.getBoundingClientRect().top) / PX;
const colAt = (x, y) => document.elementFromPoint(x, y)?.closest(".cl-col");
const timeAt = (col, y) => Number(col.dataset.day) + snapMin(minuteAt(col, y)) * 60000;

function onDown(e) {
  if (e.button !== 0 || e.pointerType !== "mouse") return;
  const side = e.target.closest(".cl-side-task");
  const col = e.target.closest(".cl-col");
  const node = e.target.closest(".cl-task");
  if (side) drag = { kind: "place", id: side.dataset.id, name: side.querySelector(".cl-side-name").textContent, x: e.clientX, y: e.clientY, active: false };
  else if (node && col) {
    const t = board.getTasks().find((x) => x.id === node.dataset.id);
    if (!t) return;
    const at = Number(col.dataset.day) + minuteAt(col, e.clientY) * 60000;
    drag = { kind: e.target.classList.contains("cl-resize") ? "size" : "move", t, node, x: e.clientX, y: e.clientY, active: false, grab: at - t.startAt, startAt: t.startAt, endAt: endOf(t) };
  } else if (col) {
    const m = snapMin(minuteAt(col, e.clientY));
    drag = { kind: "new", col, from: m, to: m, x: e.clientX, y: e.clientY, active: false };
  } else return;
  e.preventDefault();
}

function ghostIn(col, from, to, text) {
  drag.ghost ??= el("div", "cl-task cl-ghost");
  if (drag.ghost.parentElement !== col) col.append(drag.ghost);
  Object.assign(drag.ghost.style, { top: `${from * PX}px`, height: `${Math.max(STEP, to - from) * PX}px`, left: "0", width: "calc(100% - 8px)" });
  drag.ghost.textContent = text;
}

function onMove(e) {
  if (!drag) return;
  if (!drag.active) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.active = true;
    document.body.classList.add("cl-dragging");
    drag.node?.classList.add("dragging");
  }
  if (drag.kind === "new") {
    drag.to = snapMin(minuteAt(drag.col, e.clientY));
    const a = Math.min(drag.from, drag.to);
    const z = Math.max(drag.from, drag.to, a + STEP);
    ghostIn(drag.col, a, z, `${hm(Number(drag.col.dataset.day) + a * 60000)}–${hm(Number(drag.col.dataset.day) + z * 60000)}`);
  } else if (drag.kind === "place") {
    const col = colAt(e.clientX, e.clientY);
    drag.col = col;
    if (!col) return drag.ghost?.remove();
    const m = snapMin(minuteAt(col, e.clientY));
    ghostIn(col, m, m + 60, `${hm(Number(col.dataset.day) + m * 60000)} ${drag.name}`);
  } else {
    const col = colAt(e.clientX, e.clientY);
    if (!col) return;
    const at = Number(col.dataset.day) + minuteAt(col, e.clientY) * 60000;
    const len = endOf(drag.t) - drag.t.startAt;
    const snap = (t) => startOfDay(t) + snapMin((t - startOfDay(t)) / 60000) * 60000;
    if (drag.kind === "move") {
      drag.startAt = snap(at - drag.grab);
      drag.endAt = drag.startAt + len;
    } else {
      drag.startAt = drag.t.startAt;
      drag.endAt = Math.max(drag.t.startAt + STEP * 60000, snap(at - drag.grab + len));
    }
    const d = startOfDay(drag.startAt);
    const from = (drag.startAt - d) / 60000;
    const target = document.querySelector(`.cl-col[data-day="${d}"]`) ?? col;
    ghostIn(target, from, Math.min(1440, from + (drag.endAt - drag.startAt) / 60000), `${hm(drag.startAt)}–${hm(drag.endAt)} ${drag.t.name}`);
  }
}

function onUp(e) {
  const d = drag;
  drag = null;
  if (!d) return;
  document.body.classList.remove("cl-dragging");
  d.ghost?.remove();
  d.node?.classList.remove("dragging");
  suppressClick = true;
  setTimeout(() => (suppressClick = false));
  const day = (col) => Number(col.dataset.day);
  if (d.kind === "new") {
    const a = d.active ? Math.min(d.from, d.to) : d.from;
    const z = d.active ? Math.max(d.from, d.to, a + STEP) : Math.min(1440, a + 60);
    return openTask({ startAt: day(d.col) + a * 60000, endAt: day(d.col) + z * 60000, status: "planned" });
  }
  if (d.kind === "place") {
    if (!d.active) return openTask({ taskId: d.id });
    if (!d.col) return;
    // dropped from the side list: an hour there; a new task becomes planned
    const at = timeAt(d.col, e.clientY);
    const t = board.getTasks().find((x) => x.id === d.id);
    return board.update(d.id, { startAt: at, endAt: at + 36e5, ...(t?.status === "new" ? { status: "planned" } : {}) }).catch(report);
  }
  if (!d.active) return openTask({ taskId: d.t.id });
  board.update(d.t.id, { startAt: d.startAt, endAt: d.endAt }).catch(report);
}

/* touch: a tap on a task opens it, on an empty place makes one there (an hour) */
function onClick(e) {
  if (suppressClick || e.pointerType === "mouse") return;
  const node = e.target.closest(".cl-task, .cl-cell-task, .cl-side-task");
  if (node) return openTask({ taskId: node.dataset.id });
  const col = e.target.closest(".cl-col");
  if (col) {
    const at = Number(col.dataset.day) + Math.floor(minuteAt(col, e.clientY) / 30) * 30 * 60000;
    return openTask({ startAt: at, endAt: at + 36e5, status: "planned" });
  }
  const cell = e.target.closest(".cl-cell");
  if (cell && !e.target.closest(".cl-cell-num")) openTask({ startAt: Number(cell.dataset.day) + 9 * 36e5, endAt: Number(cell.dataset.day) + 10 * 36e5, status: "planned" });
}

/* the mouse on the month: a click on a task opens it, on an empty part of a day makes one at 09:00 */
function onMonthClick(e) {
  if (e.pointerType !== "mouse") return;
  const n = e.target.closest(".cl-cell-task");
  if (n) return openTask({ taskId: n.dataset.id });
  const cell = e.target.closest(".cl-cell");
  if (cell && !e.target.closest(".cl-cell-num, .cl-cell-more")) openTask({ startAt: Number(cell.dataset.day) + 9 * 36e5, endAt: Number(cell.dataset.day) + 10 * 36e5, status: "planned" });
}

/* ---------- app ---------- */

export default {
  id: "calendar",
  name: "Calendar",
  what: "calendar of tasks",
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M5 5h22v24H5z"/><path stroke="#fff" stroke-width="2.4" d="M5 11h22M11 3v5M21 3v5"/><path fill="#fff" d="M9 15h4v4H9zM15 15h4v4h-4zM9 21h4v4H9z"/></svg>`,

  init() {
    $("cl-prev").addEventListener("click", () => step(-1));
    $("cl-next").addEventListener("click", () => step(1));
    $("cl-today").addEventListener("click", () => {
      anchor = startOfDay(Date.now());
      scrolled = false;
      render();
    });
    $("cl-views").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-view]");
      if (!b) return;
      view = b.dataset.view;
      render();
    });
    $("cl-plan").addEventListener("change", () => ((showPlan = $("cl-plan").checked), render()));
    $("cl-fact").addEventListener("change", () => ((showFact = $("cl-fact").checked), render()));
    $("cl-notify").addEventListener("click", async () => {
      $("cl-notify-msg").textContent = (await setNotify("calendar", !notifyOn("calendar"))) ?? "";
      render();
    });
    $("cl-new").addEventListener("click", () => {
      const h = new Date();
      h.setHours(h.getHours() + 1, 0, 0, 0);
      openTask({ startAt: h.getTime(), endAt: h.getTime() + 36e5, status: "planned" });
    });
    const main = $("cl-main");
    main.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", (e) => drag && e.pointerType === "mouse" && onUp(e));
    window.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !drag) return;
      drag.ghost?.remove();
      drag.node?.classList.remove("dragging");
      drag = null;
      document.body.classList.remove("cl-dragging");
    });
    main.addEventListener("click", onClick);
    $("cl-grid").addEventListener("click", onMonthClick);
    board.subscribe(() => !$("app-calendar").hidden && !drag?.active && render());
    routine.subscribe(() => !$("app-calendar").hidden && !drag?.active && render());
    setInterval(() => !$("app-calendar").hidden && !document.hidden && !drag && view !== "month" && render(), 60000);
  },

  start: () => Promise.all([board.start(), routine.start(), goals.load()]),

  show() {
    render();
  },
};

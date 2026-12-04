/* the Calendar app: a month of days with the tasks planned for them (a task's date, "YYYY-MM-DD": a day, no time of
   day). the list on the left holds the open tasks without a date; drag a task onto a day, to another day, or back
   to the list. a click on a task opens its dialog (the board's, over the calendar), a click on an empty part of a
   day makes a new task for that day */

import * as board from "../board/model.js";
import * as goals from "../goals/model.js";
import { $, el } from "../../shared/util.js";
import { openIn } from "../../shared/link.js";
import { ymd, addDays, startOfDay, startOfWeek } from "../../shared/time.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

let month = firstOfMonth(Date.now()); // the first day of the month shown
let drag = null; // { id, node, ghost, x, y, dx, dy, active, target }
let suppressClick = false;
let dirty = false; // changes that came during a drag, drawn when it ends

function firstOfMonth(t) {
  const d = new Date(startOfDay(t));
  d.setDate(1);
  return d.getTime();
}

const report = (e) => alert(e?.message || String(e));
const openTask = (arg) => openIn("board", arg, { stay: true });

function step(dir) {
  const d = new Date(month);
  d.setMonth(d.getMonth() + dir);
  month = d.getTime();
  render();
}

/* ---------- render ---------- */

function chip(t) {
  const goal = goals.goalById(t.goalId);
  const n = el("div", `cl-chip s-${t.status}`, t.name);
  n.dataset.id = t.id;
  n.tabIndex = 0;
  n.title = [t.name, board.STATUS_NAMES[t.status], goal && `goal: ${goal.name}`].filter(Boolean).join("\n");
  n.addEventListener("keydown", (e) => e.key === "Enter" && openTask({ taskId: t.id }));
  return n;
}

function render() {
  if (drag?.active) return (dirty = true);
  dirty = false;
  const d = new Date(month);
  $("cl-title").textContent = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  const tasks = board.getTasks(); // by rank: the board's order inside a day too

  const side = $("cl-side");
  side.textContent = "";
  const undated = tasks.filter((t) => !t.date && t.status !== "done");
  side.append(el("h3", "", `No date · ${undated.length}`));
  const list = el("div", "cl-side-list");
  for (const t of undated) list.append(chip(t));
  if (!undated.length) list.append(el("div", "muted", "Every open task has a day."));
  side.append(list);

  const byDate = new Map();
  for (const t of tasks) if (t.date) byDate.set(t.date, [...(byDate.get(t.date) ?? []), t]);
  const grid = $("cl-month");
  grid.textContent = "";
  for (const w of WD) grid.append(el("div", "cl-wd", w));
  const from = startOfWeek(month);
  const next = new Date(month);
  next.setMonth(next.getMonth() + 1);
  const weeks = Math.ceil((next.getTime() - from) / (7 * 864e5) - 1e-9); // 4 to 6 rows: only the weeks of this month
  grid.style.gridTemplateRows = `auto repeat(${weeks}, minmax(0, 1fr))`;
  const today = ymd(Date.now());
  for (let i = 0; i < weeks * 7; i++) {
    const day = addDays(from, i);
    const date = ymd(day);
    const cell = el("div", `cl-cell${new Date(day).getMonth() !== d.getMonth() ? " other" : ""}${date === today ? " today" : ""}`);
    cell.dataset.date = date;
    cell.title = "Click an empty place to add a task for this day";
    cell.append(el("span", "cl-num", String(new Date(day).getDate())));
    const box = el("div", "cl-cell-tasks");
    for (const t of byDate.get(date) ?? []) box.append(chip(t));
    cell.append(box);
    grid.append(cell);
  }
}

/* ---------- drag and drop (the mouse; a finger opens the task, its date is in the dialog) ---------- */

function onDown(e) {
  if (e.button !== 0 || e.pointerType !== "mouse") return;
  const c = e.target.closest(".cl-chip");
  if (!c) return;
  const r = c.getBoundingClientRect();
  drag = { id: c.dataset.id, node: c, ghost: null, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, active: false, target: null };
  e.preventDefault();
}

function onMove(e) {
  if (!drag) return;
  if (!drag.active) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.active = true;
    drag.ghost = drag.node.cloneNode(true);
    drag.ghost.classList.add("cl-ghost");
    drag.ghost.style.width = `${drag.node.getBoundingClientRect().width}px`;
    document.body.append(drag.ghost);
    drag.node.classList.add("dragging");
    document.body.classList.add("cl-dragging");
  }
  drag.ghost.style.left = `${e.clientX - drag.dx}px`;
  drag.ghost.style.top = `${e.clientY - drag.dy}px`;
  document.querySelectorAll(".cl-drop").forEach((n) => n.classList.remove("cl-drop"));
  const under = document.elementFromPoint(e.clientX, e.clientY);
  drag.target = under?.closest(".cl-cell") ?? under?.closest(".cl-side") ?? null;
  drag.target?.classList.add("cl-drop");
}

function endDrag(drop) {
  const d = drag;
  drag = null;
  if (!d) return;
  suppressClick = true;
  setTimeout(() => (suppressClick = false));
  if (!d.active) return openTask({ taskId: d.id });
  d.ghost.remove();
  d.node.classList.remove("dragging");
  document.body.classList.remove("cl-dragging");
  document.querySelectorAll(".cl-drop").forEach((n) => n.classList.remove("cl-drop"));
  const t = board.getTasks().find((x) => x.id === d.id);
  const date = d.target?.classList.contains("cl-cell") ? d.target.dataset.date : null;
  if (!drop || !t || !d.target || date === (t.date ?? null)) return dirty && render();
  // onto a day: planned for it (a new task becomes planned); onto the list: no date
  board.update(t.id, { date, ...(date && t.status === "new" ? { status: "planned" } : {}) }).catch(report);
}

/* a click: a task opens (a finger; the mouse opens it on release above), an empty place of a day makes a task */
function onClick(e) {
  if (suppressClick) return;
  const c = e.target.closest(".cl-chip");
  if (c) return e.pointerType !== "mouse" && openTask({ taskId: c.dataset.id });
  const cell = e.target.closest(".cl-cell");
  if (cell) openTask({ date: cell.dataset.date, status: "planned" });
}

/* ---------- app ---------- */

export default {
  id: "calendar",
  name: "Calendar",
  what: "tasks by day",
  icon: `<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M5 5h22v24H5z"/><path stroke="#fff" stroke-width="2.4" d="M5 11h22M11 3v5M21 3v5"/><path fill="#fff" d="M9 15h4v4H9zM15 15h4v4h-4zM9 21h4v4H9z"/></svg>`,

  init() {
    $("cl-prev").addEventListener("click", () => step(-1));
    $("cl-next").addEventListener("click", () => step(1));
    $("cl-today").addEventListener("click", () => {
      month = firstOfMonth(Date.now());
      render();
    });
    $("cl-new").addEventListener("click", () => openTask({ date: ymd(Date.now()), status: "planned" }));
    const main = $("cl-main");
    main.addEventListener("pointerdown", onDown);
    main.addEventListener("click", onClick);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", (e) => drag && e.pointerType === "mouse" && endDrag(true));
    window.addEventListener("pointercancel", () => drag && endDrag(false));
    window.addEventListener("keydown", (e) => e.key === "Escape" && drag?.active && endDrag(false));
    board.subscribe(() => !$("app-calendar").hidden && render());
    goals.subscribe(() => !$("app-calendar").hidden && render());
  },

  start: () => Promise.all([board.start(), goals.load()]),

  show() {
    render();
  },
};
